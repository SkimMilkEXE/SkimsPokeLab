import { StatTable } from './models';

// one entry of assets/data/pokemon.json (built by scripts/build-data.mjs)
export interface DexPokemon {
  id: number;
  key: string; // pokeapi key, e.g. raichu-alola
  name: string; // english display name, e.g. Alolan Raichu
  form: string | null;
  speciesId: number; // national dex number
  generation: number;
  types: string[];
  stats: StatTable;
  abilities: { name: string; hidden: boolean }[];
  isDefault: boolean;
  isMega: boolean;
  isGmax: boolean;
  region: string | null;
  battleOnly: boolean;
  legendary: boolean;
  mythical: boolean;
  showdown: string | null; // showdown name, null for forms showdown doesn't list
  sprite: number | null; // cell in sprites.png
}

// one entry of assets/data/dexes.json
export interface DexList {
  key: string;
  name: string;
  region: string | null;
  versionGroups: string[];
  species: number[];
}

export const TYPES = [
  'normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
];

export type FormFilter = 'all' | 'base' | 'forms' | 'mega' | 'regional';
export type DexSort = 'number' | 'bst' | 'speed' | 'name';

export interface DexFilters {
  query: string;
  type: string; // '' = any
  generation: number | null;
  forms: FormFilter;
}

export function baseStatTotal(p: DexPokemon): number {
  const s = p.stats;
  return s.hp + s.atk + s.def + s.spa + s.spd + s.spe;
}

// a number searches the dex number, anything else the english or showdown name
export function filterDex(list: DexPokemon[], f: DexFilters): DexPokemon[] {
  const q = f.query.trim().toLowerCase().replace(/^#/, '');
  const byNumber = /^\d+$/.test(q);
  return list.filter((p) => {
    if (q && (byNumber ? p.speciesId !== Number(q) : !(p.name.toLowerCase().includes(q) || p.showdown?.toLowerCase().includes(q)))) {
      return false;
    }
    if (f.type && !p.types.includes(f.type)) return false;
    if (f.generation !== null && p.generation !== f.generation) return false;
    switch (f.forms) {
      case 'base': return p.isDefault;
      case 'forms': return !p.isDefault;
      case 'mega': return p.isMega;
      case 'regional': return p.region !== null;
      default: return true;
    }
  });
}

// returns a new array; stat sorts are highest first, ties fall back to dex order
export function sortDex(list: DexPokemon[], sort: DexSort): DexPokemon[] {
  const byNumber = (a: DexPokemon, b: DexPokemon) => a.speciesId - b.speciesId || a.id - b.id;
  const compare: Record<DexSort, (a: DexPokemon, b: DexPokemon) => number> = {
    number: byNumber,
    bst: (a, b) => baseStatTotal(b) - baseStatTotal(a) || byNumber(a, b),
    speed: (a, b) => b.stats.spe - a.stats.spe || byNumber(a, b),
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return [...list].sort(compare[sort]);
}

// what a normal run in this game can use: default forms of species in the game's pokedexes,
// plus that region's regional forms (galarian forms in sword, paldean tauros in scarlet...)
// shortcut: other per-game forms (rotom appliances, etc.) are left out, upgrade with per-game form data
export function inGame(dexes: DexList[], pokedexKeys: string[]): (p: DexPokemon) => boolean {
  const lists = dexes.filter((d) => pokedexKeys.includes(d.key));
  const species = new Set(lists.flatMap((d) => d.species));
  const regions = new Set(lists.map((d) => d.region));
  return (p) => species.has(p.speciesId) && (p.isDefault || (p.region !== null && regions.has(p.region)));
}

export type TierField = 'tier' | 'doublesTier' | 'natDexTier';

// which smogon tier list fits a format. vgc and battle stadium are played without tiers
export function tierField(formatId: string, doubles: boolean): TierField | null {
  if (/vgc|bss|battlestadium/.test(formatId)) return null;
  if (doubles) return 'doublesTier';
  return formatId.includes('nationaldex') ? 'natDexTier' : 'tier';
}
