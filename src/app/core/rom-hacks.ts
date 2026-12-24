import { Encounter } from './encounters';
import { GameLearnsetFile } from './learnsets';
import { toID } from './names';
import { GameVersion } from './team-list';

// rom hacks (plan 16.2): a hack is its base game's data plus small override files in data/games/<hack>/.
// the app never includes, downloads or links to roms or patches, only to the hack's official page

export type OverrideKind = 'encounters' | 'learnsets' | 'bosses';
const OVERRIDE_KINDS: OverrideKind[] = ['encounters', 'learnsets', 'bosses'];

export interface HackFlags {
  difficultyModes?: string[]; // separate boss teams or caps per mode
  levelScaling?: boolean; // boss levels follow the player's team
  levelCapsEnforced?: boolean; // the hack enforces caps itself
  customSpecies?: boolean; // new species or forms
  modernMechanics?: boolean; // newer-gen mechanics on an old base
}

export interface HackManifest {
  id: string; // also the folder name and the game key teams store
  name: string;
  base: string; // base game's version key, e.g. "platinum"
  hackVersion: string; // the hack release the data is for, e.g. "1.3"
  author: string;
  url: string; // the hack's official page or thread, never a download site
  sources: string[]; // where the data came from
  verified: boolean;
  overrides: OverrideKind[]; // which override files the folder has
  flags: HackFlags;
}

// what the game picker and data lookups know about a hack
export interface HackInfo {
  base: string; // base version key
  baseGroup: string; // base version group, for learnsets
  hackVersion: string;
  author: string;
  url: string;
}

export type ManifestResult = { manifest: HackManifest; error?: never } | { manifest?: never; error: string };

const isString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);

// checks a manifest.json against the shape above and the real base games. folder is what hacks.json named
export function validateManifest(raw: unknown, folder: string, versions: GameVersion[]): ManifestResult {
  if (!raw || typeof raw !== 'object') return { error: `${folder}: manifest.json is not an object` };
  const m = raw as Record<string, unknown>;
  for (const key of ['id', 'name', 'base', 'hackVersion', 'author', 'url'] as const) {
    if (!isString(m[key])) return { error: `${folder}: "${key}" is missing` };
  }
  if (m['id'] !== folder) return { error: `${folder}: id "${String(m['id'])}" doesn't match its folder` };
  if (versions.some((v) => v.key === m['id'])) return { error: `${folder}: id clashes with an official game` };
  if (!versions.some((v) => v.key === m['base'])) return { error: `${folder}: base game "${String(m['base'])}" doesn't exist` };
  if (!/^https:\/\//.test(m['url'] as string)) return { error: `${folder}: url must start with https://` };
  if (!isStringList(m['sources']) || !m['sources'].length) return { error: `${folder}: "sources" needs at least one source` };
  if (typeof m['verified'] !== 'boolean') return { error: `${folder}: "verified" must be true or false` };
  const overrides = m['overrides'] ?? [];
  if (!Array.isArray(overrides) || overrides.some((o) => !OVERRIDE_KINDS.includes(o as OverrideKind))) {
    return { error: `${folder}: "overrides" can only list ${OVERRIDE_KINDS.join(', ')}` };
  }
  const flags = m['flags'] ?? {};
  if (typeof flags !== 'object' || Array.isArray(flags)) return { error: `${folder}: "flags" must be an object` };
  return { manifest: { ...(m as unknown as HackManifest), overrides: overrides as OverrideKind[], flags: flags as HackFlags } };
}

// the game picker entry: the base game's pokedex and generation under the hack's own key
export function hackVersion(manifest: HackManifest, base: GameVersion): GameVersion {
  return {
    key: manifest.id,
    name: manifest.name,
    versionGroup: manifest.id,
    generation: base.generation,
    pokedexes: base.pokedexes,
    hack: { base: base.key, baseGroup: base.versionGroup, hackVersion: manifest.hackVersion, author: manifest.author, url: manifest.url },
  };
}

// ---------- override files ----------

// encounters.json: whole areas, by showdown species name so the files stay readable
export interface EncounterOverrides {
  areas: Record<string, { species: string; method: string; minLevel: number; maxLevel: number; rate: number; conditions?: string[] }[]>;
}

// learnsets.json: a pokemon's whole learnset, by showdown species and move name
export interface LearnsetOverrides {
  pokemon: Record<string, { level?: [string, number][]; machine?: string[]; tutor?: string[]; egg?: string[] }>;
}

export interface ApplyResult<T> {
  data: T;
  problems: string[]; // names that didn't match, shown in the console for whoever edits the files
}

// a listed area replaces the base game's area entirely; an empty list removes it. other areas stay as they are
export function applyEncounters(
  base: Encounter[], overrides: EncounterOverrides, pokemonId: (species: string) => number | null,
): ApplyResult<Encounter[]> {
  const problems: string[] = [];
  const replaced = new Set(Object.keys(overrides.areas ?? {}).map(toID));
  const rows = base.filter((e) => !replaced.has(toID(e.area)));
  for (const [area, list] of Object.entries(overrides.areas ?? {})) {
    for (const row of list) {
      const pokemon = pokemonId(row.species);
      if (pokemon === null) {
        problems.push(`encounters: "${row.species}" in ${area} isn't a known Pokémon`);
        continue;
      }
      const { method, minLevel, maxLevel, rate, conditions } = row;
      rows.push({ pokemon, area, method, minLevel, maxLevel, rate, ...(conditions ? { conditions } : {}) });
    }
  }
  return { data: rows, problems };
}

// a listed pokemon's learnset replaces the base game's. move names must exist in the move list (from @pkmn data)
export function applyLearnsets(
  base: GameLearnsetFile, overrides: LearnsetOverrides,
  pokemonId: (species: string) => number | null, moveName: (name: string) => string | null,
): ApplyResult<GameLearnsetFile> {
  const problems: string[] = [];
  const moves = [...base.moves];
  const indexOf = new Map(moves.map((m, i) => [toID(m), i]));
  // a move's index in the file's list, adding moves the base game didn't have
  const moveIndex = (name: string, species: string): number | null => {
    const proper = moveName(name);
    if (!proper) {
      problems.push(`learnsets: "${name}" for ${species} isn't a known move`);
      return null;
    }
    let index = indexOf.get(toID(proper));
    if (index === undefined) {
      index = moves.push(proper) - 1;
      indexOf.set(toID(proper), index);
    }
    return index;
  };
  const indexes = (names: string[] | undefined, species: string) =>
    (names ?? []).flatMap((n) => { const i = moveIndex(n, species); return i === null ? [] : [i]; });

  const pokemon = new Map(base.pokemon);
  for (const [species, set] of Object.entries(overrides.pokemon ?? {})) {
    const id = pokemonId(species);
    if (id === null) {
      problems.push(`learnsets: "${species}" isn't a known Pokémon`);
      continue;
    }
    const level = (set.level ?? []).flatMap(([name, lvl]): [number, number][] => {
      const i = moveIndex(name, species);
      return i === null ? [] : [[i, lvl]];
    });
    pokemon.set(id, { L: level, M: indexes(set.machine, species), T: indexes(set.tutor, species), E: indexes(set.egg, species) });
  }
  // shortcut: tm numbers come from the base game, so a hack that renumbers tms shows the old numbers; add a machines override then
  return { data: { moves, machines: base.machines, pokemon: [...pokemon] }, problems };
}
