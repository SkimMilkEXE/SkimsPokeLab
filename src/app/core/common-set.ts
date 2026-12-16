import { StatTable } from './models';
import { NATURES, setEv, STAT_KEYS } from './stats';
import { PokemonUsage } from './usage';

// set auto-fill (plan 6.2 D): the most common choice in each part of the set, from smogon usage stats.
// values stay smogon ids ("heavydutyboots"); the caller turns them into names

export interface CommonSet {
  moves: string[];
  item: string | null;
  ability: string | null;
  nature: string | null;
  evs: StatTable | null;
  tera: string | null; // capitalised, the way members store it
}

// "Jolly:0/252/0/0/4/252" (showdown stat order) -> nature and evs; null for anything else
export function parseSpread(spread: string): { nature: string; evs: StatTable } | null {
  const match = /^([A-Za-z]+):(\d+(?:\/\d+){5})$/.exec(spread);
  const nature = NATURES.find((n) => n.name.toLowerCase() === match?.[1].toLowerCase());
  if (!match || !nature) return null;
  const values = match[2].split('/').map(Number);
  let evs: StatTable = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  STAT_KEYS.forEach((stat, i) => (evs = setEv(evs, stat, values[i]))); // keeps 252 per stat and 510 total
  return { nature: nature.name, evs };
}

export function commonSet(usage: PokemonUsage, gen: number): CommonSet {
  const spread = usage.spreads.map((s) => parseSpread(s.value)).find((s) => s !== null) ?? null;
  const tera = gen === 9 ? usage.tera[0]?.value : undefined;
  return {
    moves: usage.moves.slice(0, 4).map((m) => m.value),
    item: usage.items[0]?.value ?? null,
    ability: usage.abilities[0]?.value ?? null,
    nature: gen >= 3 ? (spread?.nature ?? null) : null,
    evs: spread?.evs ?? null,
    tera: tera ? tera.charAt(0).toUpperCase() + tera.slice(1) : null,
  };
}
