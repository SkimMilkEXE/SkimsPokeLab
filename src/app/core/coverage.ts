import { effectiveness, TypeChart } from './analysis';
import { toID } from './names';
import { orderedTypes, pairTypes } from './type-explorer';

// the coverage calc tool: how well a set of attacking move types hits every type, single and dual, and which real
// pokemon wall it. each target keeps the best multiplier any of the move types gets on it

export const COVERAGE_RULES = {
  moveSlots: 4, // a moveset's size, highlighted in the picker
  suggestions: 3, // best types to add
};

export type Bucket = 'super' | 'neutral' | 'resisted' | 'immune';

export const bucketOf = (m: number): Bucket => (m > 1 ? 'super' : m === 1 ? 'neutral' : m > 0 ? 'resisted' : 'immune');

export interface Hit {
  types: string[]; // the defending types
  multiplier: number; // the best any attack gets
  by: string[]; // attack types that get it
}

// the best multiplier `attacks` get on a pokemon of `types` (with `ability`), and which attacks get it
export function bestHit(chart: TypeChart, attacks: string[], types: string[], ability: string | null = null, gen = 9): Hit {
  if (!attacks.length) return { types, multiplier: 0, by: [] };
  const hits = attacks.map((a) => ({ a, m: effectiveness(chart, a, types, ability, gen) }));
  // wonder guard (shedinja) only lets super-effective hits through
  if (toID(ability ?? '') === 'wonderguard') for (const h of hits) if (h.m <= 1) h.m = 0;
  const multiplier = Math.max(...hits.map((h) => h.m));
  return { types, multiplier, by: hits.filter((h) => h.m === multiplier && multiplier > 0).map((h) => h.a) };
}

// every single type and every unique pair of types in the chart (171 with 18 types)
export function allTypings(chart: TypeChart): string[][] {
  const types = orderedTypes(chart);
  return types.flatMap((a, i) => types.slice(i).map((b) => pairTypes(a, b)));
}

export function bucketCounts(hits: Hit[]): Record<Bucket, number> {
  const counts: Record<Bucket, number> = { super: 0, neutral: 0, resisted: 0, immune: 0 };
  for (const h of hits) counts[bucketOf(h.multiplier)]++;
  return counts;
}

export interface TypeSuggestion {
  type: string;
  newSuper: number; // typings this type would newly hit super effectively
  wallsFixed: number; // typings now resisted or immune that it would hit at least neutrally
}

// each type not picked yet, scored by what it adds to the set: walls fixed first, then new super-effective hits
export function suggestTypes(chart: TypeChart, attacks: string[], gen = 9): TypeSuggestion[] {
  const typings = allTypings(chart);
  const now = typings.map((t) => bestHit(chart, attacks, t, null, gen).multiplier);
  return orderedTypes(chart)
    .filter((t) => !attacks.includes(t))
    .map((type) => {
      let newSuper = 0;
      let wallsFixed = 0;
      typings.forEach((typing, i) => {
        const m = Math.max(now[i], effectiveness(chart, type, typing, null, gen));
        if (now[i] <= 1 && m > 1) newSuper++;
        if (now[i] < 1 && m >= 1) wallsFixed++;
      });
      return { type, newSuper, wallsFixed };
    })
    .filter((s) => s.newSuper || s.wallsFixed)
    .sort((a, b) => b.wallsFixed - a.wallsFixed || b.newSuper - a.newSuper)
    .slice(0, COVERAGE_RULES.suggestions);
}

// pokemon.json keeps a regional form's species generation (alolan raichu says 1); the region says when it arrived
const REGION_GENS: Record<string, number> = { alola: 7, galar: 8, hisui: 8, paldea: 9 };
export const introducedIn = (p: { generation: number; region: string | null }): number =>
  Math.max(p.generation, REGION_GENS[p.region ?? ''] ?? 0);

export interface WallPokemon {
  id: number;
  name: string;
  types: string[];
  abilities: { name: string }[];
  bst: number;
}

export interface Wall<T extends WallPokemon = WallPokemon> {
  pokemon: T;
  multiplier: number; // the best the attacks get on it
  ability: string | null; // set when it only walls them with this ability (levitate, flash fire...)
}

// pokemon that take less than neutral from every attack, strongest (by base stat total) first
export function walls<T extends WallPokemon>(chart: TypeChart, attacks: string[], pokemon: T[], gen = 9): Wall<T>[] {
  if (!attacks.length) return [];
  return pokemon
    .flatMap((p): Wall<T>[] => {
      const plain = bestHit(chart, attacks, p.types, null, gen).multiplier;
      if (plain < 1) return [{ pokemon: p, multiplier: plain, ability: null }];
      const best = p.abilities
        .map((a) => ({ ability: a.name, m: bestHit(chart, attacks, p.types, a.name, gen).multiplier }))
        .sort((a, b) => a.m - b.m)[0];
      return best && best.m < 1 ? [{ pokemon: p, multiplier: best.m, ability: best.ability }] : [];
    })
    .sort((a, b) => b.pokemon.bst - a.pokemon.bst || a.pokemon.id - b.pokemon.id);
}
