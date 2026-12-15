import { StatTable } from './models';

// stat formulas, natures, ev/iv limits and presets (gen 3 onward rules)

export type StatKey = keyof StatTable;
export const STAT_KEYS: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

export const MAX_EV = 252;
export const MAX_EV_TOTAL = 510;
export const MAX_IV = 31;

export interface Nature {
  name: string;
  plus: StatKey | null; // null for the five neutral natures
  minus: StatKey | null;
}

// the 25 natures in showdown order; checked against @pkmn/sim in stats.spec.ts
export const NATURES: Nature[] = [
  { name: 'Adamant', plus: 'atk', minus: 'spa' }, { name: 'Bashful', plus: null, minus: null },
  { name: 'Bold', plus: 'def', minus: 'atk' }, { name: 'Brave', plus: 'atk', minus: 'spe' },
  { name: 'Calm', plus: 'spd', minus: 'atk' }, { name: 'Careful', plus: 'spd', minus: 'spa' },
  { name: 'Docile', plus: null, minus: null }, { name: 'Gentle', plus: 'spd', minus: 'def' },
  { name: 'Hardy', plus: null, minus: null }, { name: 'Hasty', plus: 'spe', minus: 'def' },
  { name: 'Impish', plus: 'def', minus: 'spa' }, { name: 'Jolly', plus: 'spe', minus: 'spa' },
  { name: 'Lax', plus: 'def', minus: 'spd' }, { name: 'Lonely', plus: 'atk', minus: 'def' },
  { name: 'Mild', plus: 'spa', minus: 'def' }, { name: 'Modest', plus: 'spa', minus: 'atk' },
  { name: 'Naive', plus: 'spe', minus: 'spd' }, { name: 'Naughty', plus: 'atk', minus: 'spd' },
  { name: 'Quiet', plus: 'spa', minus: 'spe' }, { name: 'Quirky', plus: null, minus: null },
  { name: 'Rash', plus: 'spa', minus: 'spd' }, { name: 'Relaxed', plus: 'def', minus: 'spe' },
  { name: 'Sassy', plus: 'spd', minus: 'spe' }, { name: 'Serious', plus: null, minus: null },
  { name: 'Timid', plus: 'spe', minus: 'atk' },
];

export function findNature(name: string | null): Nature | null {
  return NATURES.find((n) => n.name === name) ?? null;
}

export function natureMultiplier(nature: Nature | null, stat: StatKey): number {
  if (!nature || nature.plus === nature.minus) return 1;
  return stat === nature.plus ? 1.1 : stat === nature.minus ? 0.9 : 1;
}

// the main-series formula. shedinja always has 1 hp
export function calcStat(stat: StatKey, base: number, iv: number, ev: number, level: number, nature: Nature | null, shedinja = false): number {
  const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
  if (stat === 'hp') return shedinja ? 1 : core + level + 10;
  return Math.floor((core + 5) * natureMultiplier(nature, stat));
}

export function calcStats(base: StatTable, ivs: StatTable, evs: StatTable, level: number, nature: Nature | null, shedinja = false): StatTable {
  const out = {} as StatTable;
  for (const stat of STAT_KEYS) out[stat] = calcStat(stat, base[stat], ivs[stat], evs[stat], level, nature, shedinja);
  return out;
}

export const evTotal = (evs: StatTable): number => STAT_KEYS.reduce((sum, s) => sum + evs[s], 0);

// sets one ev, clamped to 0-252 and to what's left of the 510 total
export function setEv(evs: StatTable, stat: StatKey, value: number): StatTable {
  const room = MAX_EV_TOTAL - (evTotal(evs) - evs[stat]);
  const clean = Math.max(0, Math.min(MAX_EV, room, Math.floor(value) || 0));
  return { ...evs, [stat]: clean };
}

export function setIv(ivs: StatTable, stat: StatKey, value: number): StatTable {
  return { ...ivs, [stat]: Math.max(0, Math.min(MAX_IV, Math.floor(value) || 0)) };
}

export const clampLevel = (level: number): number => Math.max(1, Math.min(100, Math.floor(level) || 1));

export interface StatPreset {
  label: string;
  apply: (evs: StatTable, ivs: StatTable) => { evs: StatTable; ivs: StatTable };
}

const spread = (hp: number, atk: number, def: number, spa: number, spd: number, spe: number): StatTable => ({ hp, atk, def, spa, spd, spe });
const evSpread = (evs: StatTable) => (_: StatTable, ivs: StatTable) => ({ evs, ivs });

export const STAT_PRESETS: StatPreset[] = [
  { label: 'Fast physical', apply: evSpread(spread(4, 252, 0, 0, 0, 252)) },
  { label: 'Fast special', apply: evSpread(spread(4, 0, 0, 252, 0, 252)) },
  { label: 'Physical wall', apply: evSpread(spread(252, 0, 252, 0, 4, 0)) },
  { label: 'Special wall', apply: evSpread(spread(252, 0, 4, 0, 252, 0)) },
  { label: '0 Atk', apply: (evs, ivs) => ({ evs: { ...evs, atk: 0 }, ivs: { ...ivs, atk: 0 } }) }, // less foul play and confusion damage
  { label: '0 Spe (Trick Room)', apply: (evs, ivs) => ({ evs: { ...evs, spe: 0 }, ivs: { ...ivs, spe: 0 } }) },
];
