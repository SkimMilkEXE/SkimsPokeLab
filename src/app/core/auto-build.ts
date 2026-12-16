import { TypeChart } from './analysis';
import { StatTable, TeamMode } from './models';
import { toID } from './names';

// auto-build, simple rules version: attacking side from base stats, strongest stab moves,
// then the moves that add the most super-effective coverage

export interface BuildMove {
  name: string;
  type: string; // lowercase
  category: 'Physical' | 'Special' | 'Status';
  power: number;
  accuracy: number | null; // null = never misses
  level: number | null; // lowest level-up level, null when not learned by level-up
  drawback: boolean; // charge turn, recharge, self-ko or delayed hit
}

export interface BuildInput {
  base: StatTable;
  types: string[];
  level: number;
  mode: TeamMode;
  gen: number;
  moves: BuildMove[];
  chart: TypeChart;
  items: string[]; // item names that exist in this generation
  requiredItem: string | null; // forms that only exist holding an item (Ogerpon-Cornerstone, Zacian-Crowned)
}

export interface BuiltSet {
  moves: string[];
  nature: string | null;
  evs: StatTable | null; // null = leave the evs alone
  item: string | null | undefined; // undefined = leave the item alone
}

// every scoring weight in one place
export const BUILD_WEIGHTS = {
  stab: 1.5,
  offSide: 0.5, // a move from the weaker attacking side
  sameType: 0.3, // a second move of a type already picked
  perNewType: 0.25, // bonus per defending type the move newly hits super-effectively
  fastSpeed: 80, // base speed from which the set runs max speed
};

// moves with a catch the flags don't show (needs a condition, only works once, hurts the user)
const AWKWARD = new Set(['focuspunch', 'dreameater', 'fakeout', 'firstimpression', 'lastresort', 'belch', 'synchronoise', 'steelbeam', 'mindblown', 'chloroblast', 'snore', 'spitup', 'burnup', 'doubleshock', 'hyperspacefury', 'naturalgift', 'fling']);

const NO_EVS: StatTable = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

export function autoBuild(input: BuildInput): BuiltSet {
  const physical = input.base.atk >= input.base.spa;
  const fast = input.base.spe >= BUILD_WEIGHTS.fastSpeed;
  const moves = pickMoves(input, physical ? 'Physical' : 'Special');

  // no natures before gen 3; gens 1-2 just max every stat
  const nature = input.gen < 3 ? null : fast ? (physical ? 'Jolly' : 'Timid') : physical ? 'Adamant' : 'Modest';
  // a playthrough keeps its own evs and item, unless the form needs one
  if (input.mode !== 'competitive') return { moves, nature, evs: null, item: input.requiredItem ?? undefined };

  const attack = physical ? 'atk' : 'spa';
  const evs = input.gen < 3
    ? { hp: 252, atk: 252, def: 252, spa: 252, spd: 252, spe: 252 }
    : fast
      ? { ...NO_EVS, hp: 4, [attack]: 252, spe: 252 }
      : { ...NO_EVS, hp: 252, [attack]: 252, [physical ? 'def' : 'spd']: 4 };
  const wanted = fast ? ['Life Orb', 'Leftovers'] : ['Leftovers', 'Life Orb'];
  const item = input.requiredItem ?? wanted.find((name) => input.items.includes(name)) ?? null;
  return { moves, nature, evs, item };
}

// up to four damaging moves. a playthrough only uses level-up moves it has reached
export function pickMoves(input: BuildInput, side: 'Physical' | 'Special'): string[] {
  const usable = input.moves.filter((m) =>
    m.category !== 'Status' && m.power > 1 && !m.drawback && !AWKWARD.has(toID(m.name)) &&
    (input.mode === 'competitive' || (m.level !== null && m.level <= input.level)));
  // shortcut: multi-hit and variable-power moves count at their listed power, add hit counts if sets look weak
  const score = (m: BuildMove) => m.power * ((m.accuracy ?? 100) / 100) *
    (input.types.includes(m.type) ? BUILD_WEIGHTS.stab : 1) * (m.category === side ? 1 : BUILD_WEIGHTS.offSide);

  const picked: BuildMove[] = [];
  const hit = new Set<string>();
  const defending = Object.keys(input.chart);
  while (picked.length < 4) {
    let best: BuildMove | null = null;
    let bestValue = 0;
    for (const m of usable) {
      if (picked.includes(m)) continue;
      const newTypes = defending.filter((d) => !hit.has(d) && (input.chart[m.type]?.[d] ?? 1) >= 2).length;
      const repeat = picked.some((p) => p.type === m.type) ? BUILD_WEIGHTS.sameType : 1;
      const value = score(m) * repeat * (1 + BUILD_WEIGHTS.perNewType * newTypes);
      if (value > bestValue) {
        best = m;
        bestValue = value;
      }
    }
    if (!best) break;
    picked.push(best);
    for (const d of defending) if ((input.chart[best.type]?.[d] ?? 1) >= 2) hit.add(d);
  }
  return picked.map((m) => m.name);
}

// fisher-yates on a copy; `random` is swappable so tests stay repeatable
export function shuffle<T>(list: T[], random: () => number = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
