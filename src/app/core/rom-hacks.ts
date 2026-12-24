import { DexPokemon, TYPES } from './dex';
import { Encounter } from './encounters';
import { GameLearnsetFile } from './learnsets';
import { StatTable } from './models';
import { toID } from './names';
import { GameVersion } from './team-list';

// rom hacks (plan 16.2): a hack is its base game's data plus small override files in data/games/<hack>/.
// the app never includes, downloads or links to roms or patches, only to the hack's official page

export type OverrideKind = 'encounters' | 'learnsets' | 'bosses' | 'species' | 'moves';
const OVERRIDE_KINDS: OverrideKind[] = ['encounters', 'learnsets', 'bosses', 'species', 'moves'];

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
  // the generation whose type chart, moves and damage calc the hack plays by, when it's newer than its base
  // (renegade platinum adds the fairy type to a gen 4 game, so 6)
  mechanicsGen?: number;
  devOnly?: boolean; // only shown in dev builds, until the data's authors say it can ship
}

// what the game picker and data lookups know about a hack
export interface HackInfo {
  base: string; // base version key
  baseGroup: string; // base version group, for learnsets
  hackVersion: string;
  author: string;
  url: string;
  sources: string[]; // where its data came from, for the credits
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
  if (m['devOnly'] !== undefined && typeof m['devOnly'] !== 'boolean') return { error: `${folder}: "devOnly" must be true or false` };
  if (typeof m['verified'] !== 'boolean') return { error: `${folder}: "verified" must be true or false` };
  const overrides = m['overrides'] ?? [];
  if (!Array.isArray(overrides) || overrides.some((o) => !OVERRIDE_KINDS.includes(o as OverrideKind))) {
    return { error: `${folder}: "overrides" can only list ${OVERRIDE_KINDS.join(', ')}` };
  }
  const mechanicsGen = m['mechanicsGen'];
  if (mechanicsGen !== undefined && !(Number.isInteger(mechanicsGen) && (mechanicsGen as number) >= 1 && (mechanicsGen as number) <= 9)) {
    return { error: `${folder}: "mechanicsGen" must be a generation from 1 to 9` };
  }
  const flags = m['flags'] ?? {};
  if (typeof flags !== 'object' || Array.isArray(flags)) return { error: `${folder}: "flags" must be an object` };
  return { manifest: { ...(m as unknown as HackManifest), overrides: overrides as OverrideKind[], flags: flags as HackFlags } };
}

// the game picker entry: the base game's pokedex under the hack's own key. its generation is the one the hack
// plays by, so every screen picks the right type chart, move data and calc without knowing about hacks
export function hackVersion(manifest: HackManifest, base: GameVersion): GameVersion {
  return {
    key: manifest.id,
    name: manifest.name,
    versionGroup: manifest.id,
    generation: manifest.mechanicsGen ?? base.generation,
    pokedexes: base.pokedexes,
    hack: { base: base.key, baseGroup: base.versionGroup, hackVersion: manifest.hackVersion, author: manifest.author, url: manifest.url,
      sources: manifest.sources,
    },
  };
}

// ---------- override files ----------

// encounters.json: whole areas, by showdown species name so the files stay readable
export interface EncounterOverrides {
  replaceAll?: boolean; // the file lists every area, in story order, so none of the base game's are kept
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

// a listed area replaces the base game's area entirely; an empty list removes it. other areas stay as they are,
// unless replaceAll is set
export function applyEncounters(
  base: Encounter[], overrides: EncounterOverrides, pokemonId: (species: string) => number | null,
): ApplyResult<Encounter[]> {
  const problems: string[] = [];
  const replaced = new Set(Object.keys(overrides.areas ?? {}).map(toID));
  const rows = overrides.replaceAll ? [] : base.filter((e) => !replaced.has(toID(e.area)));
  for (const [order, [area, list]] of Object.entries(overrides.areas ?? {}).entries()) {
    for (const row of list) {
      const pokemon = pokemonId(row.species);
      if (pokemon === null) {
        problems.push(`encounters: "${row.species}" in ${area} isn't a known Pokémon`);
        continue;
      }
      const { method, minLevel, maxLevel, rate, conditions } = row;
      rows.push({ pokemon, area, method, minLevel, maxLevel, rate, ...(conditions ? { conditions } : {}), ...(overrides.replaceAll ? { order } : {}) });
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

// species.json: changed pokemon by showdown name. only the fields listed change; stats can be partial
export interface SpeciesOverrides {
  pokemon: Record<string, { types?: string[]; stats?: Partial<StatTable>; abilities?: string[] }>;
}

// moves.json: changed moves by showdown name
export interface MoveOverrides {
  moves: Record<string, { type?: string; power?: number; accuracy?: number }>;
}

// one game's changes, keyed by toID, for the calc and the move info shown on screens
export interface HackPatch {
  species: Map<string, { types?: string[]; stats?: Partial<StatTable>; abilities?: string[] }>;
  moves: Map<string, { type?: string; power?: number; accuracy?: number }>;
}

const STAT_NAMES: (keyof StatTable)[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const validTypes = (types: unknown): types is string[] =>
  Array.isArray(types) && types.length >= 1 && types.length <= 2 && types.every((t) => (TYPES as readonly string[]).includes(t));
const validStat = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 255;

// checks species and move files and keeps the good entries, so one typo doesn't drop a whole hack
export function buildPatch(
  species: SpeciesOverrides | null, moves: MoveOverrides | null, knownSpecies: (name: string) => boolean, knownMove: (name: string) => boolean,
): ApplyResult<HackPatch> {
  const problems: string[] = [];
  const patch: HackPatch = { species: new Map(), moves: new Map() };
  for (const [name, change] of Object.entries(species?.pokemon ?? {})) {
    if (!knownSpecies(name)) {
      problems.push(`species: "${name}" isn't a known Pokémon`);
      continue;
    }
    if (change.types !== undefined && !validTypes(change.types)) {
      problems.push(`species: ${name} has types ${JSON.stringify(change.types)}, which aren't one or two real types`);
      continue;
    }
    const stats = change.stats ?? {};
    const bad = Object.entries(stats).filter(([k, v]) => !STAT_NAMES.includes(k as keyof StatTable) || !validStat(v));
    if (bad.length) {
      problems.push(`species: ${name} has bad stats ${bad.map(([k, v]) => `${k}=${v}`).join(', ')}`);
      continue;
    }
    if (change.abilities !== undefined && !(isStringList(change.abilities) && change.abilities.length <= 3)) {
      problems.push(`species: ${name} has abilities ${JSON.stringify(change.abilities)}, which should be up to three names`);
      continue;
    }
    patch.species.set(toID(name), change);
  }
  for (const [name, change] of Object.entries(moves?.moves ?? {})) {
    if (!knownMove(name)) {
      problems.push(`moves: "${name}" isn't a known move`);
      continue;
    }
    if (change.type !== undefined && !validTypes([change.type])) {
      problems.push(`moves: ${name} has type "${change.type}", which isn't a real type`);
      continue;
    }
    if ((change.power !== undefined && !(Number.isInteger(change.power) && change.power >= 0 && change.power <= 250))
      || (change.accuracy !== undefined && !(Number.isInteger(change.accuracy) && change.accuracy >= 1 && change.accuracy <= 100))) {
      problems.push(`moves: ${name} has a power or accuracy out of range`);
      continue;
    }
    patch.moves.set(toID(name), change);
  }
  return { data: patch, problems };
}

// the dex with a hack's species changes applied: types, stats and abilities replaced where given.
// abilities are listed in game order, the third one being the hidden ability
export function applySpecies(pokemon: DexPokemon[], patch: HackPatch): DexPokemon[] {
  return pokemon.map((p) => {
    const change = p.showdown ? patch.species.get(toID(p.showdown)) : undefined;
    if (!change) return p;
    return {
      ...p,
      types: change.types ?? p.types,
      stats: { ...p.stats, ...change.stats },
      abilities: change.abilities ? change.abilities.map((name, i) => ({ name, hidden: i === 2 })) : p.abilities,
    };
  });
}