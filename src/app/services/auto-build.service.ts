import { inject, Injectable } from '@angular/core';
import { autoBuild, shuffle } from '../core/auto-build';
import { DexPokemon } from '../core/dex';
import { problemsByMember } from '../core/legality';
import { newMember } from '../core/members';
import { Team, TeamMember } from '../core/models';
import { ShowdownService } from './showdown.service';

// auto-build and random team, shared by the team screen and the editor
@Injectable({ providedIn: 'root' })
export class AutoBuildService {
  private readonly showdown = inject(ShowdownService);

  // fills moves and nature; competitive also gets evs and an item
  async build(member: TeamMember, entry: DexPokemon, team: Team, gen: number): Promise<TeamMember> {
    const format = team.mode === 'competitive' ? team.format : null;
    const [pool, chart, items, requiredItem] = await Promise.all([
      this.showdown.movePool(member.species, gen, format), this.showdown.typeChart(gen), this.showdown.items(gen),
      this.showdown.requiredItem(member.species, gen),
    ]);
    const set = autoBuild({
      base: entry.stats, types: entry.types, level: member.level, mode: team.mode, gen,
      moves: pool.moves, chart, items: items.map((i) => i.name), requiredItem,
    });
    return {
      ...member,
      moves: set.moves,
      nature: set.nature,
      evs: set.evs ?? member.evs,
      item: set.item === undefined ? member.item : set.item,
    };
  }

  // six different species, each auto-built. `pool` is what the team may pick from (already limited to the game's
  // pokedex in a normal run); competitive keeps only what the format allows and swaps out any set that fails
  async randomTeam(team: Team, pool: DexPokemon[], gen: number): Promise<TeamMember[]> {
    let candidates = pool.filter((p) => p.showdown && !p.battleOnly && !p.isMega && !p.isGmax &&
      (team.mode === 'competitive' || (!p.legendary && !p.mythical)));
    if (team.mode === 'competitive') {
      const legal = await this.showdown.legalSpecies(team.format, candidates.map((p) => p.showdown ?? ''));
      if (legal) {
        const full = legal.filter((l) => l.fullyEvolved);
        const names = new Set((full.length >= 6 ? full : legal).map((l) => l.name)); // little cup formats need unevolved ones
        candidates = candidates.filter((p) => names.has(p.showdown ?? ''));
      }
    }

    const queue = shuffle(candidates);
    const usedSpecies = new Set<number>();
    const next = (): DexPokemon | null => {
      while (queue.length) {
        const entry = queue.shift() as DexPokemon;
        if (!usedSpecies.has(entry.speciesId)) {
          usedSpecies.add(entry.speciesId);
          return entry;
        }
      }
      return null;
    };
    const make = (slot: number, entry: DexPokemon) =>
      this.build(newMember(slot, entry.showdown ?? '', entry.abilities[0]?.name ?? null, team.mode), entry, team, gen);

    const members: TeamMember[] = [];
    for (let slot = 0; slot < 6; slot++) {
      const entry = next();
      if (!entry) break;
      members.push(await make(slot, entry));
    }

    // a few rounds of replacing sets the validator rejects (an illegal ability, an item clause...)
    for (let round = 0; team.mode === 'competitive' && round < 5; round++) {
      const check = await this.showdown.validate(team.format, members);
      const bad = check ? [...problemsByMember(check.problems, members).bySlot.keys()] : [];
      if (!bad.length) break;
      for (const slot of bad) {
        const entry = next();
        if (entry) members[slot] = await make(slot, entry);
      }
    }
    return members;
  }
}
