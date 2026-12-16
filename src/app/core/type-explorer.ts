import { effectiveness, TypeChart } from './analysis';
import { TYPES } from './dex';

// the type chart tool: one generation's types in game order, what a single type does, and what hits a dual type

// game order (normal, fire, water...) rather than showdown's alphabetical order, so it reads like the games' charts
export function orderedTypes(chart: TypeChart): string[] {
  return TYPES.filter((t) => t in chart);
}

export interface TypeProfile {
  attacks: { strong: string[]; resisted: string[]; none: string[] }; // 2×, ½×, 0× when this type attacks
  defends: { weak: string[]; resists: string[]; immune: string[] }; // 2×, ½×, 0× when it's hit
}

export function typeProfile(chart: TypeChart, type: string): TypeProfile {
  const types = orderedTypes(chart);
  const dealt = (t: string) => chart[type]?.[t] ?? 1;
  const taken = (t: string) => chart[t]?.[type] ?? 1;
  return {
    attacks: { strong: types.filter((t) => dealt(t) > 1), resisted: types.filter((t) => dealt(t) > 0 && dealt(t) < 1), none: types.filter((t) => dealt(t) === 0) },
    defends: { weak: types.filter((t) => taken(t) > 1), resists: types.filter((t) => taken(t) > 0 && taken(t) < 1), immune: types.filter((t) => taken(t) === 0) },
  };
}

// a pokemon's types; the same type twice is a single-type pokemon
export const pairTypes = (first: string, second: string): string[] => (first === second ? [first] : [first, second]);

// what `attack` does to a pokemon of `first`/`second` type, without abilities
export const pairMultiplier = (chart: TypeChart, attack: string, first: string, second: string): number =>
  effectiveness(chart, attack, pairTypes(first, second));

// every attacking type against a pokemon's types, grouped by multiplier, highest first (4×, 2×, 1×, ½×, ¼×, 0×)
export function defenseGroups(chart: TypeChart, types: string[]): { multiplier: number; types: string[] }[] {
  const groups = new Map<number, string[]>();
  for (const attack of orderedTypes(chart)) {
    const m = effectiveness(chart, attack, types);
    groups.set(m, [...(groups.get(m) ?? []), attack]);
  }
  return [...groups].sort((a, b) => b[0] - a[0]).map(([multiplier, list]) => ({ multiplier, types: list }));
}
