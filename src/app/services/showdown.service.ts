import { Injectable } from '@angular/core';
import type { ID, PokemonSet } from '@pkmn/sim'; // types only, so the package still loads lazily
import { chartFromShowdown, TypeChart } from '../core/analysis';
import { tierField } from '../core/dex';
import { itemFits } from '../core/items';
import { GameMove, learnLabels, newestGenWithData } from '../core/learnsets';
import { validatorName } from '../core/legality';
import { TeamMember } from '../core/models';
import { toID } from '../core/names';
import { HackPatch } from '../core/rom-hacks';
import { NameLookup } from '../core/showdown-text';

// the move fields the editor needs, from a @pkmn/sim move
function moveOption(
  move: { id: string; name: string; type: string; category: MoveOption['category']; basePower: number; accuracy: number | true; pp: number;
    shortDesc: string; desc: string; flags: { charge?: 1; recharge?: 1; futuremove?: 1 }; selfdestruct?: unknown },
  learned: string[], level: number | null,
): MoveOption {
  return {
    id: move.id,
    name: move.name,
    type: move.type.toLowerCase(),
    category: move.category,
    power: move.basePower,
    accuracy: move.accuracy === true ? null : move.accuracy,
    pp: move.pp,
    desc: move.shortDesc || move.desc,
    learned,
    level,
    drawback: !!(move.flags.charge || move.flags.recharge || move.flags.futuremove || move.selfdestruct),
  };
}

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
  drawback: boolean; // charge turn, recharge, self-ko or delayed hit
}

export interface AbilityOption {
  name: string;
  hidden: boolean;
  desc: string;
}

export interface ItemOption {
  name: string;
  desc: string;
  forSpecies: boolean; // made for one pokemon (Light Ball, a mega stone, Ogerpon's masks)
}

export interface FormatOption {
  id: string;
  name: string; // "[Gen 9] OU"
  gen: number;
}

type Sim = typeof import('@pkmn/sim');

// the only place that touches @pkmn/sim. it's several MB, so it loads on first use instead of at startup
@Injectable({ providedIn: 'root' })
export class ShowdownService {
  private sim?: Promise<Sim>;

  private load(): Promise<Sim> {
    this.sim ??= import('@pkmn/sim');
    return this.sim;
  }

  private async dex(gen: number) {
    return (await this.load()).Dex.forGen(gen);
  }

  // a validator for a format showdown knows, or null for a typo or a retired format
  private async validator(format: string | null) {
    if (!format) return null;
    const sim = await this.load();
    const found = sim.Dex.formats.get(format);
    return found.exists && found.effectType === 'Format' ? sim.TeamValidator.get(found.id) : null;
  }

  // every format you can build a team for, in showdown's order (newest first). random battles bring their own teams
  async formats(): Promise<FormatOption[]> {
    const sim = await this.load();
    return sim.Dex.formats
      .all()
      .filter((f) => f.effectType === 'Format' && !f.team)
      .map((f) => ({ id: f.id, name: f.name, gen: Number(/^gen(\d+)/.exec(f.mod)?.[1]) || 0 })); // format.gen isn't filled in, the mod ('gen9', 'gen8bdsp') says
  }

  // showdown's own legality check, with the format's display name ("[Gen 9] OU").
  // null when the format doesn't exist in this version of showdown
  async validate(format: string | null, members: TeamMember[]): Promise<{ format: string; problems: string[] } | null> {
    const validator = await this.validator(format);
    if (!validator) return null;
    if (!members.length) return { format: validator.format.name, problems: [] };
    const sets: PokemonSet[] = members.map((m) => ({
      name: validatorName(m),
      species: m.species,
      item: m.item ?? '',
      ability: m.ability ?? '',
      moves: m.moves,
      nature: m.nature ?? '',
      gender: '',
      evs: m.evs,
      ivs: m.ivs,
      level: m.level,
      teraType: m.teraType ?? undefined,
    }));
    return { format: validator.format.name, problems: validator.validateTeam(sets) ?? [] };
  }

  // moves the species (and its pre-evolutions) learns in `gen`. a pokemon missing from that generation's
  // games falls back to the newest generation that has data, and `gen` in the result says which one was used.
  // with a known competitive format, moves from older games are added when the validator says they transfer
  async movePool(species: string, gen: number, format: string | null = null): Promise<{ moves: MoveOption[]; gen: number | null }> {
    const dex = await this.dex(gen);
    const validator = await this.validator(format);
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
      if (!move.exists) continue;
      if (!labels.length) {
        if (!validator || validator.checkCanLearn(validator.dex.moves.get(id), validator.dex.species.get(species))) continue;
        labels.push('Older game');
      }
      moves.push(moveOption(move, labels, level));
    }
    return { moves, gen: usedGen };
  }

  // a playthrough game's own move list (pokeapi learnsets), with showdown's move details for that generation.
  // a move showdown doesn't know yet is left out
  async gameMovePool(gameMoves: GameMove[], gen: number): Promise<MoveOption[]> {
    const dex = await this.dex(gen);
    return gameMoves.flatMap((m) => {
      const move = dex.moves.get(toID(m.name));
      return move.exists ? [moveOption(move, m.labels, m.level)] : [];
    });
  }

  // species from `names` the format allows, with whether each is fully evolved. null for an unknown format
  async legalSpecies(format: string | null, names: string[]): Promise<{ name: string; fullyEvolved: boolean }[] | null> {
    const validator = await this.validator(format);
    if (!validator) return null;
    // the species check lets gigantamax, totem and cosplay forms through; their "Illegal" tier catches them
    const field = tierField(validator.format.id, validator.format.gameType === 'doubles') ?? 'tier';
    return names.flatMap((name) => {
      const species = validator.dex.species.get(name);
      if (!species.exists || species[field] === 'Illegal') return [];
      const set: PokemonSet = { name, species: species.name, item: '', ability: '', moves: [], nature: '', gender: '', evs: {} as PokemonSet['evs'], ivs: {} as PokemonSet['ivs'], level: 100 };
      return validator.checkSpecies(set, species, species, {}) ? [] : [{ name, fullyEvolved: !species.nfe }];
    });
  }

  // the item a form can't exist without (Cornerstone Mask for Ogerpon-Cornerstone), or null
  async requiredItem(species: string, gen: number): Promise<string | null> {
    const dex = await this.dex(gen);
    return dex.species.get(species).requiredItems?.[0] ?? null;
  }

  async abilities(species: string, gen: number): Promise<AbilityOption[]> {
    const dex = await this.dex(gen);
    return Object.entries(dex.species.get(species).abilities).map(([slot, name]) => ({
      name,
      hidden: slot === 'H',
      desc: dex.abilities.get(name).shortDesc,
    }));
  }

  // held items for the generation. with a species, only items that do something for it (see itemFits);
  // national dex formats also allow items from older games
  async items(gen: number, species: string | null = null, format: string | null = null): Promise<ItemOption[]> {
    const dex = await this.dex(gen);
    const holder = species ? dex.species.get(species) : null;
    const olderGames = !!format?.includes('nationaldex');
    return dex.items
      .all()
      .filter((item) => !item.isNonstandard || (olderGames && item.isNonstandard === 'Past') || holder?.requiredItems?.includes(item.name))
      .filter((item) => !holder?.exists || itemFits(item, holder))
      .map((item) => ({ name: item.name, desc: item.shortDesc || item.desc, forSpecies: !!item.itemUser?.length }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // checks imported names against the generation's data. species must also be in the bundled dex (`known`, by id)
  // so they have sprites. items from older games (mega stones, red orb) are kept: the legality check flags them
  // when the format doesn't allow them, which tells the user more than dropping them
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
        return item.exists && (!item.isNonstandard || item.isNonstandard === 'Past') ? item.name : null;
      },
      move: (name) => (dex.moves.get(name).exists ? dex.moves.get(name).name : null),
    };
  }

  // each species' smogon tier in the format's tier list (see tierField), keyed by id. null for an unknown
  // format or one played without tiers (vgc)
  async tiers(format: string | null): Promise<Map<string, string> | null> {
    const validator = await this.validator(format);
    const field = validator && tierField(validator.format.id, validator.format.gameType === 'doubles');
    if (!validator || !field) return null;
    return new Map(validator.dex.species.all().map((s) => [s.id as string, s[field]]));
  }

  // display names for smogon usage ids ("heavydutyboots" -> "Heavy-Duty Boots"). unlike nameLookup it accepts
  // items from older games, since national dex stats list them. null for an id showdown doesn't know
  async usageNames(gen: number): Promise<Record<'move' | 'item' | 'ability', (id: string) => string | null>> {
    const dex = await this.dex(gen);
    const name = (entry: { exists: boolean; name: string }) => (entry.exists ? entry.name : null);
    return {
      move: (id) => name(dex.moves.get(id)),
      item: (id) => name(dex.items.get(id)),
      ability: (id) => name(dex.abilities.get(id)),
    };
  }

  // each known move's type (lowercase), category and priority, for move chips, attack coverage and roles
  // a rom hack's patch swaps in its changed move types
  async moveInfo(names: string[], gen: number, patch?: HackPatch | null): Promise<Map<string, { type: string; category: MoveOption['category']; priority: number }>> {
    const dex = await this.dex(gen);
    return new Map(names.flatMap((name) => {
      const move = dex.moves.get(name);
      const type = patch?.moves.get(toID(name))?.type ?? move.type;
      return move.exists ? [[name, { type: type.toLowerCase(), category: move.category, priority: move.priority }] as const] : [];
    }));
  }

  // true for doubles formats (vgc, doubles ou...). null for an unknown format
  async isDoubles(format: string | null): Promise<boolean | null> {
    const validator = await this.validator(format);
    return validator ? validator.format.gameType === 'doubles' : null;
  }

  // the generation's type chart, from showdown's own data
  async typeChart(gen: number): Promise<TypeChart> {
    const dex = await this.dex(gen);
    return chartFromShowdown(dex.types.all().filter((t) => !t.isNonstandard));
  }
}
