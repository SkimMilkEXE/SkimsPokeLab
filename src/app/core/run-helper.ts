import { effectiveness, TypeChart } from './analysis';
import { Boss } from './bosses';
import { Encounter, levelKnown } from './encounters';

// the normal run helper (plan 4.2): gym coverage, catch suggestions and a balance check, each with its reasons

export const RUN_HELPER_RULES = {
  sharedWeakness: 2, // members weak to a type before the balance check flags it
  riskyShare: 0.5, // a gym is risky when more than this share of the team is weak to its type
  catchSuggestions: 5,
  minAttackers: 3, // members with attacking moves before the physical/special check speaks up
};

export interface RunMember {
  name: string;
  types: string[];
  ability: string | null;
  attacks: { move: string; type: string; category: 'Physical' | 'Special' }[]; // damaging moves only
}

export interface GymCoverage {
  bossId: string;
  status: 'ok' | 'risky' | 'gap' | 'mixed'; // mixed: no type specialty to check against
  strong: string[]; // "Marshtomp (Water Gun)", "Lotad (Grass type)"
  weak: string[]; // member names
}

export interface CatchPokemon {
  id: number;
  speciesId: number;
  name: string;
  types: string[];
}

export interface CatchSuggestion {
  pokemon: CatchPokemon;
  area: string;
  level: number;
  why: string[];
}

// encounter conditions any player meets on a first run; anything else (swarms, poké radar, a gba game in slot 2,
// story flags, in-game trades) isn't a plain catch, so it isn't suggested
const PLAIN_CONDITION = /^(time-|season-|radar-off$|swarm-no$|slot2-none$|story-progress-before-national-dex$)/;
export const plainCatch = (row: Encounter) => row.method !== 'npc-trade' && (row.conditions ?? []).every((c) => PLAIN_CONDITION.test(c));

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const typeName = (types: string[]) => types.map(cap).join('/');
const superEffective = (chart: TypeChart, attack: string, defending: string[]) => defending.some((t) => (chart[attack]?.[t] ?? 1) > 1);

export function joinNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// a member's attacking types: its damaging moves, or its own types while no moves are picked
const attackTypes = (m: RunMember) =>
  m.attacks.length ? m.attacks.map((a) => ({ type: a.type, via: a.move })) : m.types.map((t) => ({ type: t, via: `${cap(t)} type` }));

// for each boss: who on the team hits its type super-effectively, and who is weak to it
export function gymCoverage(team: RunMember[], bosses: Boss[], chart: TypeChart, gen: number): GymCoverage[] {
  return bosses.map((boss) => {
    if (!boss.types.length) return { bossId: boss.id, status: 'mixed', strong: [], weak: [] };
    const strong = team.flatMap((m) => {
      const hit = attackTypes(m).find((a) => superEffective(chart, a.type, boss.types));
      return hit ? [`${m.name} (${hit.via})`] : [];
    });
    const weak = team.filter((m) => boss.types.some((t) => effectiveness(chart, t, m.types, m.ability, gen) > 1)).map((m) => m.name);
    const status = !strong.length ? 'gap' : weak.length > team.length * RUN_HELPER_RULES.riskyShare ? 'risky' : 'ok';
    return { bossId: boss.id, status, strong, weak };
  });
}

// one line per type nothing on the team is strong against: "Nothing on your team is strong against Water (Juan, Wallace)."
export function gapLines(bosses: Boss[], coverage: GymCoverage[]): string[] {
  const byType = new Map<string, string[]>();
  for (const boss of bosses) {
    if (coverage.find((c) => c.bossId === boss.id)?.status !== 'gap') continue;
    const type = typeName(boss.types);
    byType.set(type, [...(byType.get(type) ?? []), boss.name]);
  }
  return [...byType].map(([type, names]) => `Nothing on your team is strong against ${type} (${joinNames(names)}).`);
}

// wild pokemon that hit the types nothing on the team handles, caught at or below the level of the bosses they help with
// shortcut: the lowest wild level stands in for "early in the game"; pokeapi has no route order. use areas.json once it exists
export function catchSuggestions(input: {
  bosses: Boss[];
  coverage: GymCoverage[];
  encounters: Encounter[];
  pokemonById: (id: number) => CatchPokemon | null;
  family: (speciesId: number) => string;
  teamFamilies: Set<string>;
  chart: TypeChart;
}): CatchSuggestion[] {
  const gaps = input.bosses.filter((b) => input.coverage.find((c) => c.bossId === b.id)?.status === 'gap');
  if (!gaps.length) return [];

  // the lowest-level encounter of each family, so one line suggests one family
  const earliest = new Map<string, { pokemon: CatchPokemon; row: Encounter }>();
  for (const row of input.encounters.filter(plainCatch)) {
    const pokemon = input.pokemonById(row.pokemon);
    if (!pokemon) continue;
    const family = input.family(pokemon.speciesId);
    if (input.teamFamilies.has(family)) continue;
    const best = earliest.get(family);
    if (!best || row.minLevel < best.row.minLevel) earliest.set(family, { pokemon, row });
  }

  const scored = [...earliest.values()].flatMap(({ pokemon, row }) => {
    const helps = gaps.filter((b) => row.minLevel <= b.aceLevel && pokemon.types.some((t) => superEffective(input.chart, t, b.types)));
    if (!helps.length) return [];
    const why = [
      `Strong against ${joinNames(helps.map((b) => `${b.name} (${typeName(b.types)})`))} with its ${typeName(pokemon.types)} type`,
      levelKnown(row) ? `Wild from Lv ${row.minLevel} at ${row.area}` : `Found at ${row.area}`,
    ];
    return [{ suggestion: { pokemon, area: row.area, level: row.minLevel, why }, helps: helps.length }];
  });
  return scored
    .sort((a, b) => b.helps - a.helps || a.suggestion.level - b.suggestion.level || a.suggestion.pokemon.id - b.suggestion.pokemon.id)
    .slice(0, RUN_HELPER_RULES.catchSuggestions)
    .map((s) => s.suggestion);
}

// shared weaknesses, one-sided attacks and hms nobody can learn, as plain lines
export function balanceCheck(
  team: RunMember[],
  chart: TypeChart,
  gen: number,
  hms: { move: string; label: string; learners: string[] }[],
): string[] {
  if (!team.length) return [];
  const lines: string[] = [];

  for (const attack of Object.keys(chart)) {
    const weak = team.filter((m) => effectiveness(chart, attack, m.types, m.ability, gen) > 1).map((m) => m.name);
    if (weak.length >= RUN_HELPER_RULES.sharedWeakness) lines.push(`${joinNames(weak)} are ${weak.length === 2 ? 'both' : 'all'} weak to ${cap(attack)}.`);
  }

  const attackers = team.filter((m) => m.attacks.length);
  if (attackers.length >= RUN_HELPER_RULES.minAttackers) {
    const categories = new Set(attackers.flatMap((m) => m.attacks.map((a) => a.category)));
    if (categories.size === 1) {
      const [only] = categories;
      lines.push(`Every attacking move on the team is ${only}, so a Pokémon with high ${only === 'Physical' ? 'Defense' : 'Sp. Def'} walls all of them.`);
    }
  }

  const missing = hms.filter((h) => !h.learners.length);
  if (missing.length) lines.push(`Nobody on the team can learn ${joinNames(missing.map((h) => `${h.move} (${h.label})`))}.`);
  return lines;
}
