import { Injectable } from '@angular/core';
import type { ID } from '@pkmn/sim'; // type only, so the package still loads lazily
import { learnLabels, newestGenWithData } from '../core/learnsets';
import { toID } from '../core/names';
import { NameLookup } from '../core/showdown-text';

export interface MoveOption {
  id: string;
  name: string;
  type: string; // lowercase, matches TYPES
  category: 'Physical' | 'Special' | 'Status';
  power: number;
  accuracy: number | null; // null = never misses
  pp: number;
  desc: string;
  learned: string[]; // "Lv 27", "TM", "Egg"...
  level: number | null;
}

export interface AbilityOption {
  name: string;
  hidden: boolean;
  desc: string;
}

export interface ItemOption {
  name: string;
  desc: string;
}

type Sim = typeof import('@pkmn/sim');

// the only place that touches @pkmn/sim. it's several MB, so it loads on first use instead of at startup
@Injectable({ providedIn: 'root' })
export class ShowdownService {
  private sim?: Promise<Sim>;

  private async dex(gen: number) {
    this.sim ??= import('@pkmn/sim');
    return (await this.sim).Dex.forGen(gen);
  }

  // moves the species (and its pre-evolutions) learns in `gen`. a pokemon missing from that generation's
  // games falls back to the newest generation that has data, and `gen` in the result says which one was used.
  // shortcut: moves only legal by transfer from older games aren't listed, the format validator (milestone 3) covers those
  async movePool(species: string, gen: number): Promise<{ moves: MoveOption[]; gen: number | null }> {
    const dex = await this.dex(gen);
    const codes = new Map<string, string[]>();
    for (const part of dex.species.getFullLearnset(toID(species) as ID)) {
      for (const [move, sources] of Object.entries(part.learnset ?? {})) {
        codes.set(move, [...(codes.get(move) ?? []), ...sources]);
      }
    }
    const usedGen = newestGenWithData([...codes.values()], gen);
    if (usedGen === null) return { moves: [], gen: null };

    const moves: MoveOption[] = [];
    for (const [id, sources] of codes) {
      const { labels, level } = learnLabels(sources, usedGen);
      const move = dex.moves.get(id);
      if (!labels.length || !move.exists) continue;
      moves.push({
        id,
        name: move.name,
        type: move.type.toLowerCase(),
        category: move.category,
        power: move.basePower,
        accuracy: move.accuracy === true ? null : move.accuracy,
        pp: move.pp,
        desc: move.shortDesc || move.desc,
        learned: labels,
        level,
      });
    }
    return { moves, gen: usedGen };
  }

  async abilities(species: string, gen: number): Promise<AbilityOption[]> {
    const dex = await this.dex(gen);
    return Object.entries(dex.species.get(species).abilities).map(([slot, name]) => ({
      name,
      hidden: slot === 'H',
      desc: dex.abilities.get(name).shortDesc,
    }));
  }

  async items(gen: number): Promise<ItemOption[]> {
    const dex = await this.dex(gen);
    return dex.items
      .all()
      .filter((item) => !item.isNonstandard)
      .map((item) => ({ name: item.name, desc: item.shortDesc || item.desc }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // checks imported names against the generation's data. species must also be in the bundled dex (`known`, by id)
  // so they have sprites; items skip anything showdown marks nonstandard, the same list the editor offers
  async nameLookup(gen: number, known: Set<string>): Promise<NameLookup> {
    const dex = await this.dex(gen);
    return {
      species: (name) => {
        const species = dex.species.get(name);
        return species.exists && known.has(toID(species.name)) ? species.name : null;
      },
      ability: (name) => (dex.abilities.get(name).exists ? dex.abilities.get(name).name : null),
      item: (name) => {
        const item = dex.items.get(name);
        return item.exists && !item.isNonstandard ? item.name : null;
      },
      move: (name) => (dex.moves.get(name).exists ? dex.moves.get(name).name : null),
    };
  }

  // each known move's type (lowercase), for the colored chips on the team sheet
  async moveTypes(names: string[], gen: number): Promise<Map<string, string>> {
    const dex = await this.dex(gen);
    return new Map(names.flatMap((name) => {
      const move = dex.moves.get(name);
      return move.exists ? [[name, move.type.toLowerCase()] as const] : [];
    }));
  }
}
