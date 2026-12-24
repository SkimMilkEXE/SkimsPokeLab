// where to catch it and version exclusives (plan 4.2), from pokeapi's encounter data per game version

// one row of assets/data/encounters/<version>.json
export interface Encounter {
  pokemon: number; // pokeapi pokemon id
  area: string;
  method: string; // key into games.json encounterMethods
  minLevel: number; // 0 when the source has no levels (see levelKnown)
  maxLevel: number;
  rate: number; // % chance in that area and method; 0 for gifts and static encounters
  conditions?: string[]; // time of day, season, story flags...
  order?: number; // the area's place in story order, when the source lists areas that way
}

// rows from the nuzlocke tracker data only say which species are in an area, not their levels
export const levelKnown = (row: Encounter): boolean => row.minLevel > 0;

// one row of assets/data/evolutions.json (only the fields used here)
export interface Evolution {
  species: number; // the evolved species
  from: number;
  chain: number;
}

// species id -> evolution family (chain id). a species that never evolves is its own family
export function familyOf(evolutions: Evolution[]): (species: number) => string {
  const chains = new Map<number, number>();
  for (const e of evolutions) {
    chains.set(e.species, e.chain);
    chains.set(e.from, e.chain);
  }
  return (species) => (chains.has(species) ? `chain-${chains.get(species)}` : `species-${species}`);
}

// families with any wild, gift or static encounter in one version
function familiesIn(rows: Encounter[], speciesOf: (pokemon: number) => number | null, family: (species: number) => string): Set<string> {
  const found = new Set<string>();
  for (const r of rows) {
    const species = speciesOf(r.pokemon);
    if (species !== null) found.add(family(species));
  }
  return found;
}

export interface ExclusiveMark {
  kind: 'mine' | 'partner'; // mine: only your version has it; partner: only the other version does
  label: string; // "Only in Ruby", "Sapphire only"
}

// families one version of a pair has and the other doesn't. empty when either side has no encounter data,
// since "missing" would then mean "no data", not "not in the game"
export function versionExclusives(
  mine: { name: string; rows: Encounter[] }, partner: { name: string; rows: Encounter[] },
  speciesOf: (pokemon: number) => number | null, family: (species: number) => string,
): Map<string, ExclusiveMark> {
  const marks = new Map<string, ExclusiveMark>();
  if (!mine.rows.length || !partner.rows.length) return marks;
  const ours = familiesIn(mine.rows, speciesOf, family);
  const theirs = familiesIn(partner.rows, speciesOf, family);
  for (const f of ours) if (!theirs.has(f)) marks.set(f, { kind: 'mine', label: `Only in ${mine.name}` });
  for (const f of theirs) if (!ours.has(f)) marks.set(f, { kind: 'partner', label: `${partner.name} only` });
  return marks;
}

export interface CatchInfo {
  // the pokemon itself, or the nearest earlier stage that can be caught when it can't
  via: number | null; // species id of that earlier stage; null when it's the pokemon itself
  rows: Encounter[]; // lowest level first
}

// where to catch a pokemon in one version. a pokemon with no encounters of its own points at its nearest
// pre-evolution that has some (catch Treecko, evolve it into Grovyle)
export function whereToCatch(
  rows: Encounter[], pokemonId: number, species: number, evolutions: Evolution[], defaultPokemon: (species: number) => number,
): CatchInfo {
  const sorted = (list: Encounter[]) => [...list].sort((a, b) => a.minLevel - b.minLevel || a.area.localeCompare(b.area));
  const own = rows.filter((r) => r.pokemon === pokemonId);
  if (own.length) return { via: null, rows: sorted(own) };
  const parent = new Map(evolutions.map((e) => [e.species, e.from]));
  for (let stage = parent.get(species); stage !== undefined; stage = parent.get(stage)) {
    const found = rows.filter((r) => r.pokemon === defaultPokemon(stage));
    if (found.length) return { via: stage, rows: sorted(found) };
  }
  return { via: null, rows: [] };
}
