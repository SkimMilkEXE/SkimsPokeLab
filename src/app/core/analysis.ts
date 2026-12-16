import { toID } from './names';

// the analysis screen's maths: type matchups, attack coverage. types are lowercase ("fire")

// chart[attacking][defending] = damage multiplier, for one generation's types
export type TypeChart = Record<string, Record<string, number>>;

export const chartTypes = (chart: TypeChart): string[] => Object.keys(chart);

// showdown stores each type's damageTaken as codes: 0 normal, 1 weak (2x), 2 resist (½), 3 immune
const DAMAGE_CODES = [1, 2, 0.5, 0];

// builds a chart from showdown's type data. stellar is a tera-only type, so it's left out
export function chartFromShowdown(types: { name: string; damageTaken: Record<string, number> }[]): TypeChart {
  const names = types.map((t) => t.name).filter((n) => n !== 'Stellar');
  const chart: TypeChart = {};
  for (const attack of names) {
    chart[attack.toLowerCase()] = Object.fromEntries(
      types.filter((t) => names.includes(t.name)).map((t) => [t.name.toLowerCase(), DAMAGE_CODES[t.damageTaken[attack] ?? 0]]),
    );
  }
  return chart;
}

// abilities that change what a type does to their holder. lightning rod and storm drain only gave
// immunity from gen 5; the others behaved the same in every generation they existed in
const ABILITY_EFFECTS: Record<string, { type: string; multiplier: number; fromGen?: number }[]> = {
  'Levitate': [{ type: 'ground', multiplier: 0 }],
  'Earth Eater': [{ type: 'ground', multiplier: 0 }],
  'Flash Fire': [{ type: 'fire', multiplier: 0 }],
  'Well-Baked Body': [{ type: 'fire', multiplier: 0 }],
  'Water Absorb': [{ type: 'water', multiplier: 0 }],
  'Dry Skin': [{ type: 'water', multiplier: 0 }, { type: 'fire', multiplier: 1.25 }],
  'Storm Drain': [{ type: 'water', multiplier: 0, fromGen: 5 }],
  'Volt Absorb': [{ type: 'electric', multiplier: 0 }],
  'Motor Drive': [{ type: 'electric', multiplier: 0 }],
  'Lightning Rod': [{ type: 'electric', multiplier: 0, fromGen: 5 }],
  'Sap Sipper': [{ type: 'grass', multiplier: 0 }],
  'Thick Fat': [{ type: 'fire', multiplier: 0.5 }, { type: 'ice', multiplier: 0.5 }],
  'Heatproof': [{ type: 'fire', multiplier: 0.5 }],
  'Water Bubble': [{ type: 'fire', multiplier: 0.5 }],
  'Purifying Salt': [{ type: 'ghost', multiplier: 0.5 }],
};

// keyed by id too, so smogon's ability ids ("levitate") match as well as names
const EFFECTS_BY_ID = new Map(Object.entries(ABILITY_EFFECTS).map(([name, effects]) => [toID(name), effects]));

// how much `attack` hurts a pokemon of `types`, counting its ability (abilities only exist from gen 3)
export function effectiveness(chart: TypeChart, attack: string, types: string[], ability: string | null = null, gen = 9): number {
  let multiplier = types.reduce((m, t) => m * (chart[attack]?.[t] ?? 1), 1);
  for (const effect of gen >= 3 ? (EFFECTS_BY_ID.get(toID(ability ?? '')) ?? []) : []) {
    if (effect.type === attack && gen >= (effect.fromGen ?? 0)) multiplier *= effect.multiplier;
  }
  return multiplier;
}

export interface Defender {
  types: string[];
  ability: string | null;
}

export interface MatchupRow {
  attack: string;
  multipliers: number[]; // one per defender, in team order
  weak: number; // members taking more than 1x
  resist: number; // members taking less than 1x, immunities included
}

// every attacking type against each member of the team
export function matchupGrid(chart: TypeChart, team: Defender[], gen: number): MatchupRow[] {
  return chartTypes(chart).map((attack) => {
    const multipliers = team.map((d) => effectiveness(chart, attack, d.types, d.ability, gen));
    return {
      attack,
      multipliers,
      weak: multipliers.filter((m) => m > 1).length,
      resist: multipliers.filter((m) => m < 1).length,
    };
  });
}

export interface CoverageRow {
  defending: string;
  best: number; // the best multiplier any of the attack types gets
  superEffective: string[]; // attack types that hit it for more than 1x
}

// which single types the team's attacking move types hit hardest
export function coverage(chart: TypeChart, attackTypes: string[]): CoverageRow[] {
  const attacks = [...new Set(attackTypes)];
  return chartTypes(chart).map((defending) => {
    const hits = attacks.map((a) => ({ a, m: chart[a]?.[defending] ?? 1 }));
    return {
      defending,
      best: hits.length ? Math.max(...hits.map((h) => h.m)) : 0,
      superEffective: hits.filter((h) => h.m > 1).map((h) => h.a),
    };
  });
}

// "4×", "½", "0" for the grid cells; "" for neutral so the grid reads at a glance
export function multiplierLabel(m: number): string {
  if (m === 1) return '';
  if (m === 0) return '0';
  if (m === 0.25) return '¼';
  if (m === 0.5) return '½';
  return `${m}×`;
}
