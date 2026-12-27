import type * as SmogonCalc from '@smogon/calc';
import { StatTable, TeamMember } from './models';
import { toID } from './names';
import type { HackPatch } from './rom-hacks';

// damage calc (plan 4, damage calc): turns team members and field options into @smogon/calc calls and
// readable rows. the library is passed in, so the app can lazy-load it and tests can import it directly
export type CalcLib = typeof SmogonCalc;
export type Weather = NonNullable<SmogonCalc.State.Field['weather']>;
export type Terrain = NonNullable<SmogonCalc.State.Field['terrain']>;

// @smogon/calc is commonjs. release builds give its classes as named exports, but the dev server's prebundled copy
// only has them under `default`, so every caller unwraps it here
export function calcLib(mod: CalcLib | { default: CalcLib }): CalcLib {
  return 'Pokemon' in mod ? mod : mod.default;
}

export const WEATHERS: Weather[] = ['Sun', 'Rain', 'Sand', 'Snow', 'Hail'];
export const TERRAINS: Terrain[] = ['Electric', 'Grassy', 'Psychic', 'Misty'];

// opponent spreads. 'set' keeps the typical build; the others replace evs and use a neutral nature
export type SpreadPreset = 'set' | 'none' | 'physical' | 'special';
const ZERO: StatTable = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
const PRESET_EVS: Record<Exclude<SpreadPreset, 'set'>, StatTable> = {
  none: ZERO,
  physical: { ...ZERO, hp: 252, def: 252 },
  special: { ...ZERO, hp: 252, spd: 252 },
};
export const SPREAD_PRESETS: { key: SpreadPreset; label: string }[] = [
  { key: 'set', label: 'Typical build' },
  { key: 'none', label: 'No investment' },
  { key: 'physical', label: '252 HP / 252 Def' },
  { key: 'special', label: '252 HP / 252 SpD' },
];

export function applyPreset(member: TeamMember, preset: SpreadPreset): TeamMember {
  return preset === 'set' ? member : { ...member, evs: { ...PRESET_EVS[preset] }, nature: null };
}

export interface Screens {
  reflect: boolean;
  lightScreen: boolean;
}

export interface CalcField {
  weather: Weather | null;
  terrain: Terrain | null;
  doubles: boolean; // spread moves do 0.75x
  crit: boolean;
}

export interface CalcSide {
  member: TeamMember;
  patch?: HackPatch | null; // a rom hack's species and move changes
  tera: boolean; // terastallized into member.teraType
  screens: Screens;
}

export interface CalcRow {
  move: string;
  kind: 'damage' | 'none' | 'error';
  min: number; // % of the defender's max hp, 1 decimal
  max: number;
  ko: string; // "guaranteed 2HKO", "" when it can't ko
  desc: string; // showdown's description line
}

// floored to 1 decimal like showdown's description line, so the two always agree
const pct = (damage: number, maxHP: number) => Math.floor((damage * 1000) / maxHP) / 10;

const titleCase = (type: string) => type[0].toUpperCase() + type.slice(1);

// a rom hack's changed base stats and types, in the shape @smogon/calc's overrides take
type SpeciesOverride = NonNullable<SmogonCalc.State.Pokemon['overrides']>;
type MoveOverride = NonNullable<SmogonCalc.State.Move['overrides']>;

function speciesOverrides(lib: CalcLib, gen: number, species: string, patch: HackPatch | null | undefined): SpeciesOverride | undefined {
  const change = patch?.species.get(toID(species));
  if (!change) return undefined;
  const base = lib.Generations.get(gen as SmogonCalc.GenerationNum).species.get(lib.toID(species));
  return {
    ...(change.types ? { types: change.types.map(titleCase) as SpeciesOverride['types'] } : {}),
    ...(change.stats && base ? { baseStats: { ...base.baseStats, ...change.stats } } : {}),
  };
}

function makeMove(lib: CalcLib, gen: number, name: string, crit: boolean, patch: HackPatch | null | undefined): SmogonCalc.Move {
  const change = patch?.moves.get(toID(name));
  const overrides: MoveOverride | undefined = change && {
    ...(change.type ? { type: titleCase(change.type) as MoveOverride['type'] } : {}),
    ...(change.power !== undefined ? { basePower: change.power } : {}),
  };
  return new lib.Move(gen as SmogonCalc.GenerationNum, name, { isCrit: crit, overrides });
}

function pokemon(lib: CalcLib, gen: number, side: CalcSide): SmogonCalc.Pokemon {
  const m = side.member;
  return new lib.Pokemon(gen as SmogonCalc.GenerationNum, m.species, {
    overrides: speciesOverrides(lib, gen, m.species, side.patch),
    level: m.level,
    ability: m.ability ?? undefined,
    item: m.item ?? undefined,
    nature: m.nature ?? undefined,
    evs: m.evs,
    ivs: m.ivs,
    teraType: side.tera && m.teraType ? (m.teraType as SmogonCalc.State.Pokemon['teraType']) : undefined,
  });
}

// every move of `attacker` against `defender`. a move that can't be calculated gets an error row instead of
// breaking the rest
export function calcMoves(lib: CalcLib, gen: number, attacker: CalcSide, defender: CalcSide, field: CalcField): CalcRow[] {
  const atk = pokemon(lib, gen, attacker);
  const def = pokemon(lib, gen, defender);
  const calcField = new lib.Field({
    gameType: field.doubles ? 'Doubles' : 'Singles',
    weather: field.weather ?? undefined,
    terrain: field.terrain ?? undefined,
    attackerSide: { isReflect: attacker.screens.reflect, isLightScreen: attacker.screens.lightScreen },
    defenderSide: { isReflect: defender.screens.reflect, isLightScreen: defender.screens.lightScreen },
  });
  return attacker.member.moves.filter(Boolean).map((name): CalcRow => {
    try {
      const result = lib.calculate(gen as SmogonCalc.GenerationNum, atk, def, makeMove(lib, gen, name, field.crit, attacker.patch), calcField);
      const [min, max] = result.range();
      // status moves and immunities: the library's ko text throws on 0 damage
      if (!max) return { move: name, kind: 'none', min: 0, max: 0, ko: '', desc: result.move.category === 'Status' ? 'Status move' : 'No damage' };
      return { move: name, kind: 'damage', min: pct(min, def.maxHP()), max: pct(max, def.maxHP()), ko: result.kochance().text, desc: result.desc() };
    } catch (err) {
      console.error(err);
      return { move: name, kind: 'error', min: 0, max: 0, ko: '', desc: 'This move could not be calculated.' };
    }
  });
}

// can the library build this pokemon at all (it throws on species it doesn't know)
export function calcKnows(lib: CalcLib, gen: number, species: string): boolean {
  try {
    new lib.Pokemon(gen as SmogonCalc.GenerationNum, species);
    return true;
  } catch {
    return false;
  }
}

// final speed, so the page can say who moves first
export function calcSpeed(lib: CalcLib, gen: number, side: CalcSide): number {
  return pokemon(lib, gen, side).stats.spe;
}
