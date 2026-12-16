import { inject, Injectable } from '@angular/core';
import { autoBuild, shuffle } from '../core/auto-build';
import { commonSet } from '../core/common-set';
import { gameMoves } from '../core/learnsets';
import { DexPokemon } from '../core/dex';
import { problemsByMember } from '../core/legality';
import { newMember } from '../core/members';
import { Team, TeamMember } from '../core/models';
import { PokemonUsage, UsageSource } from '../core/usage';
import { UsageRepository } from '../data/usage-repository';
import { GameDataService } from './game-data.service';
import { SettingsService } from './settings.service';
import { MoveOption, ShowdownService } from './showdown.service';

export interface Built {
  member: TeamMember;
  source: UsageSource | null; // the usage stats the set came from; null when it came from the simple rules
}

// auto-build and random team, shared by the team screen and the editor
@Injectable({ providedIn: 'root' })
export class AutoBuildService {
  private readonly showdown = inject(ShowdownService);
  private readonly gameData = inject(GameDataService);
  private readonly usage = inject(UsageRepository);
  private readonly settings = inject(SettingsService);

  // competitive with usage stats: the most common set. otherwise the simple rules: moves and nature,
  // and in competitive evs and an item
  async build(member: TeamMember, entry: DexPokemon, team: Team, gen: number): Promise<Built> {
    const format = team.mode === 'competitive' ? team.format : null;
    const common = format ? await this.common(member, format, gen) : null;
    if (common) return common;

    const [pool, chart, items, requiredItem] = await Promise.all([
      this.movePool(member.species, entry, team, gen), this.showdown.typeChart(gen), this.showdown.items(gen),
      this.showdown.requiredItem(member.species, gen),
    ]);
    const set = autoBuild({
      base: entry.stats, types: entry.types, level: member.level, mode: team.mode, gen,
      moves: pool.moves, chart, items: items.map((i) => i.name), requiredItem,
    });
    return {
      member: { ...member, moves: set.moves, nature: set.nature, evs: set.evs ?? member.evs, item: set.item === undefined ? member.item : set.item },
      source: null,
    };
  }

  // the moves a member can pick: a playthrough game's own list when pokeapi has one (`game` names it), otherwise
  // showdown's list for the generation (`gen` says which one, for pokemon missing from that generation)
  async movePool(species: string, entry: DexPokemon | null, team: Team, gen: number):
    Promise<{ moves: MoveOption[]; gen: number | null; game: string | null }> {
    if (team.mode !== 'competitive' && team.game && entry) {
      const version = (await this.gameData.getVersions()).find((v) => v.key === team.game);
      const file = version ? await this.gameData.getLearnset(version.versionGroup) : null;
      const moves = file ? gameMoves(file, entry.id) : null;
      if (version && moves) return { moves: await this.showdown.gameMovePool(moves, gen), gen, game: version.name };
    }
    const pool = await this.showdown.movePool(species, gen, team.mode === 'competitive' ? team.format : null);
    return { ...pool, game: null };
  }

  // set auto-fill (plan 6.2 D). small samples are skipped, so a rarely used pokemon falls back to the rules
  private async common(member: TeamMember, format: string, gen: number): Promise<Built | null> {
    const found = await this.usage.pokemon(format, member.species);
    if (!found || found.usage.rawCount < this.settings.value().minBattles || !found.usage.moves.length) return null;
    return { member: await this.fromUsage(member, found.usage, gen), source: found.source };
  }

  // a member with the most common set from one pokemon's usage stats (also used for the threat check's opponents)
  async fromUsage(member: TeamMember, usage: PokemonUsage, gen: number): Promise<TeamMember> {
    const [names, requiredItem] = await Promise.all([this.showdown.usageNames(gen), this.showdown.requiredItem(member.species, gen)]);
    const set = commonSet(usage, gen);
    const moves = set.moves.flatMap((id) => names.move(id) ?? []);
    return {
      ...member,
      moves,
      item: requiredItem ?? (set.item ? names.item(set.item) : null) ?? member.item,
      ability: (set.ability ? names.ability(set.ability) : null) ?? member.ability,
      nature: set.nature ?? member.nature,
      evs: set.evs ?? member.evs,
      teraType: set.tera ?? member.teraType,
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
      this.build(newMember(slot, entry.showdown ?? '', entry.abilities[0]?.name ?? null, team.mode), entry, team, gen).then((b) => b.member);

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
