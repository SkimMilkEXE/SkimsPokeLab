// builds the bundled dex data and sprite sheet in src/assets/data from pinned pokeapi csvs and sprites.
// run with: npm run build-data (downloads are cached in scripts/.cache, so only the first run needs the network)
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

// bump these to pull newer pokeapi data, then rerun and review the diff
const POKEAPI_REF = '8ad646541e6b13fd4a51734ea7444bfd4da224be';
const SPRITES_REF = 'd7b009d97244ac1454f6ef44ed808ad5b9f8edab';
const CSV_URL = `https://raw.githubusercontent.com/PokeAPI/pokeapi/${POKEAPI_REF}/data/v2/csv`;
const SPRITE_URL = `https://raw.githubusercontent.com/PokeAPI/sprites/${SPRITES_REF}/sprites/pokemon`;

// species per area, in story order, from the open-source nuzlocke tracker (BSD-3-Clause, see THIRD-PARTY-NOTICES.md).
// only used for games pokeapi has no encounters for. it has no levels, rates or methods
const TRACKER_REF = '2b4f2ec8e0bf4d7112a210b4ac922feedb49662e';
const TRACKER_DATA = `https://raw.githubusercontent.com/Bassel-T/nuzlocke.app/${TRACKER_REF}/src/lib/data`;
const TRACKER_URL = `${TRACKER_DATA}/routes.json`;
const TRACKER_SOURCE = `https://github.com/Bassel-T/nuzlocke.app/tree/${TRACKER_REF}/src/lib/data`;
// rom hacks built from the tracker: its key -> our data/games folder, whose manifest.json is written by hand
const TRACKER_HACKS = {
  renplat: 'renegade-platinum', emrunbun: 'run-and-bun', emkaizo: 'emerald-kaizo', incem: 'inclement-emerald',
  rrss: 'rising-ruby', ssaph: 'sinking-sapphire', blaze: 'blaze-black', volt: 'volt-white',
  stormsilv: 'storm-silver', sacredgold: 'sacred-gold', radred: 'radical-red',
};
const TRACKER_GAMES = { 'brilliant-diamond': 'bd', 'shining-pearl': 'sp', scarlet: 'sc', violet: 'vi' };
const LISTED_METHOD = 'listed';

const ENGLISH = '9'; // pokeapi language id
const SPRITE_SIZE = 96;
const SHEET_COLUMNS = 32;
const STAT_KEYS = { 1: 'hp', 2: 'atk', 3: 'def', 4: 'spa', 5: 'spd', 6: 'spe' };
const REGIONS = ['alola', 'galar', 'hisui', 'paldea'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'scripts', '.cache');
const OUT = path.join(ROOT, 'src', 'assets', 'data');

const CSV_FILES = [
  'pokemon', 'pokemon_forms', 'pokemon_form_names', 'pokemon_species', 'pokemon_species_names',
  'pokemon_types', 'pokemon_stats', 'pokemon_abilities', 'ability_names', 'types',
  'versions', 'version_names', 'version_groups', 'pokedexes', 'pokedex_prose', 'pokedex_version_groups',
  'pokemon_dex_numbers', 'regions', 'encounters', 'encounter_slots', 'encounter_methods',
  'encounter_method_prose', 'encounter_condition_value_map', 'encounter_condition_values', 'encounter_condition_value_prose',
  'location_areas', 'location_area_prose', 'location_names', 'pokemon_evolution', 'evolution_triggers',
  'item_names', 'move_names', 'pokemon_moves', 'machines', 'pokemon_move_methods',
];

// ---------- helpers ----------

// csv reader for pokeapi files: quoted fields may hold commas, "" and newlines
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  const [header, ...data] = rows;
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

// one record per line, so git diffs of the generated files stay readable
export function toLines(value, depth = 0) {
  if (depth < 2 && Array.isArray(value)) {
    return value.length ? `[\n${value.map((v) => toLines(v, 2)).join(',\n')}\n]` : '[]';
  }
  if (depth < 1 && value && typeof value === 'object') {
    const entries = Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${toLines(v, depth + 1)}`);
    return `{\n${entries.join(',\n')}\n}`;
  }
  return JSON.stringify(value);
}

const groupBy = (rows, key) => {
  const map = new Map();
  for (const r of rows) map.set(r[key], [...(map.get(r[key]) ?? []), r]);
  return map;
};
const indexBy = (rows, key, value = (r) => r) => new Map(rows.map((r) => [r[key], value(r)]));
const english = (rows, key, value = 'name') =>
  indexBy(rows.filter((r) => r.local_language_id === ENGLISH), key, (r) => r[value]);
const bySlot = (a, b) => Number(a.slot) - Number(b.slot);

// ---------- transforms (pure, tested in build-data.test.mjs) ----------

// every battle-distinct pokemon (base forms, megas, regional forms, gmax...). cosmetic forms share a row
export function buildPokemon(t) {
  const species = indexBy(t.pokemon_species, 'id');
  const speciesNames = english(t.pokemon_species_names, 'pokemon_species_id');
  const formNames = indexBy(t.pokemon_form_names.filter((r) => r.local_language_id === ENGLISH), 'pokemon_form_id');
  const defaultForm = indexBy(t.pokemon_forms.filter((f) => f.is_default === '1'), 'pokemon_id');
  const typeKeys = indexBy(t.types, 'id', (r) => r.identifier);
  const abilityNames = english(t.ability_names, 'ability_id');
  const types = groupBy(t.pokemon_types, 'pokemon_id');
  const stats = groupBy(t.pokemon_stats, 'pokemon_id');
  const abilities = groupBy(t.pokemon_abilities, 'pokemon_id');

  return t.pokemon.map((p) => {
    const s = species.get(p.species_id);
    const form = defaultForm.get(p.id);
    const formName = form ? formNames.get(form.id) : undefined;
    return {
      id: Number(p.id),
      key: p.identifier,
      name: formName?.pokemon_name || speciesNames.get(p.species_id),
      form: formName?.form_name || null,
      speciesId: Number(p.species_id), // also the national dex number
      generation: Number(s.generation_id),
      types: (types.get(p.id) ?? []).sort(bySlot).map((r) => typeKeys.get(r.type_id)),
      stats: Object.fromEntries((stats.get(p.id) ?? []).map((r) => [STAT_KEYS[r.stat_id], Number(r.base_stat)])),
      abilities: (abilities.get(p.id) ?? []).sort(bySlot).map((r) => ({
        name: abilityNames.get(r.ability_id),
        hidden: r.is_hidden === '1',
      })),
      isDefault: p.is_default === '1',
      isMega: form?.is_mega === '1',
      isGmax: p.identifier.endsWith('-gmax'),
      region: REGIONS.find((r) => p.identifier.split('-').includes(r)) ?? null,
      battleOnly: form?.is_battle_only === '1',
      legendary: s.is_legendary === '1',
      mythical: s.is_mythical === '1',
      showdown: null, // set by attachShowdownNames
      sprite: null, // set by the sprite sheet step
    };
  });
}

// every game version with its version group and pokedexes, in release order
export function buildGames(t) {
  const groups = indexBy(t.version_groups, 'id');
  const versionNames = english(t.version_names, 'version_id');
  const dexKeys = indexBy(t.pokedexes, 'id', (r) => r.identifier);
  const dexesByGroup = groupBy(t.pokedex_version_groups, 'version_group_id');
  const withEncounters = new Set(t.encounters.map((e) => e.version_id));
  const methodNames = english(t.encounter_method_prose, 'encounter_method_id');

  const versions = t.versions
    .map((v) => {
      const group = groups.get(v.version_group_id);
      return {
        key: v.identifier,
        name: versionNames.get(v.id) ?? v.identifier,
        versionGroup: group.identifier,
        generation: Number(group.generation_id),
        pokedexes: (dexesByGroup.get(v.version_group_id) ?? []).map((r) => dexKeys.get(r.pokedex_id)),
        hasEncounters: withEncounters.has(v.id),
        order: Number(group.order),
      };
    })
    .sort((a, b) => a.order - b.order)
    .map(({ order, ...v }) => v);

  const encounterMethods = Object.fromEntries(
    t.encounter_methods.map((m) => [m.identifier, methodNames.get(m.id) ?? m.identifier]),
  );
  // condition key -> english text ("time-night" -> "At night"); the encounter files store the keys
  const conditionNames = english(t.encounter_condition_value_prose, 'encounter_condition_value_id');
  const encounterConditions = Object.fromEntries(
    t.encounter_condition_values.map((c) => [c.identifier, conditionNames.get(c.id) ?? c.identifier]),
  );
  return { versions, encounterMethods, encounterConditions };
}

// main-series regional pokedexes, species ids in dex order
export function buildDexes(t) {
  const names = english(t.pokedex_prose, 'pokedex_id');
  const regions = indexBy(t.regions, 'id', (r) => r.identifier);
  const groupKeys = indexBy(t.version_groups, 'id', (r) => r.identifier);
  const groups = groupBy(t.pokedex_version_groups, 'pokedex_id');
  const entries = groupBy(t.pokemon_dex_numbers, 'pokedex_id');
  return t.pokedexes
    .filter((d) => d.is_main_series === '1')
    .map((d) => ({
      key: d.identifier,
      name: names.get(d.id) ?? d.identifier,
      region: regions.get(d.region_id) ?? null,
      versionGroups: (groups.get(d.id) ?? []).map((r) => groupKeys.get(r.version_group_id)),
      species: (entries.get(d.id) ?? [])
        .sort((a, b) => Number(a.pokedex_number) - Number(b.pokedex_number))
        .map((r) => Number(r.species_id)),
    }));
}

const EVOLUTION_SKIP = new Set(['id', 'evolved_species_id', 'evolution_trigger_id']);
const EVOLUTION_FLAGS = new Set(['is_default', 'needs_overworld_rain', 'turn_upside_down', 'needs_multiplayer', 'near_special_rock']);

// one record per way a species evolves. pokeapi columns are kept generically (camelCased) so new
// evolution conditions come through without code changes; id columns are swapped for names
export function buildEvolutions(t) {
  const species = indexBy(t.pokemon_species, 'id');
  const triggers = indexBy(t.evolution_triggers, 'id', (r) => r.identifier);
  const items = english(t.item_names, 'item_id');
  const moves = english(t.move_names, 'move_id');
  const locations = english(t.location_names, 'location_id');
  const typeKeys = indexBy(t.types, 'id', (r) => r.identifier);
  const regions = indexBy(t.regions, 'id', (r) => r.identifier);
  const groupKeys = indexBy(t.version_groups, 'id', (r) => r.identifier);
  const formKeys = indexBy(t.pokemon_forms, 'id', (r) => r.identifier);
  const lookups = {
    trigger_item_id: items, held_item_id: items, known_move_id: moves, used_move_id: moves,
    location_id: locations, known_move_type_id: typeKeys, party_type_id: typeKeys, region_id: regions,
    version_group_id: groupKeys, required_pokemon_form_id: formKeys, evolved_pokemon_form_id: formKeys,
    gender_id: new Map([['1', 'female'], ['2', 'male']]),
  };

  return t.pokemon_evolution.map((row) => {
    const s = species.get(row.evolved_species_id);
    const record = {
      species: Number(row.evolved_species_id),
      from: Number(s.evolves_from_species_id),
      chain: Number(s.evolution_chain_id),
      trigger: triggers.get(row.evolution_trigger_id),
    };
    for (const [col, value] of Object.entries(row)) {
      if (EVOLUTION_SKIP.has(col) || value === '') continue;
      if (EVOLUTION_FLAGS.has(col)) {
        if (value === '1') record[camel(col)] = true;
        continue;
      }
      const lookup = lookups[col];
      const key = camel(lookup ? col.replace(/_id$/, '') : col);
      record[key] = lookup ? (lookup.get(value) ?? Number(value)) : Number.isNaN(Number(value)) ? value : Number(value);
    }
    return record;
  });
}

const camel = (s) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());

// area display name: the location name plus the sub-area from the area text, e.g. "Victory Road (B1F)".
// the area text alone is unreliable (pokeapi has "Road 101" for route 101)
export function areaName(locationName, areaText, identifier) {
  const sub = areaText?.match(/\(([^)]+)\)$/)?.[1];
  const base = locationName || areaText || identifier;
  return sub && !base.endsWith(`(${sub})`) ? `${base} (${sub})` : base;
}

// encounters per game version, one row per pokemon + area + method.
// slot rates are summed within one set of conditions; across condition sets (time, season, raid star
// rating...) the conditions are merged into one list and rate is the best of them
export function buildEncounters(t) {
  const slots = indexBy(t.encounter_slots, 'id');
  const methods = indexBy(t.encounter_methods, 'id', (r) => r.identifier);
  const areas = indexBy(t.location_areas, 'id');
  const areaNames = english(t.location_area_prose, 'location_area_id');
  const locationNames = english(t.location_names, 'location_id');
  const conditionKeys = indexBy(t.encounter_condition_values, 'id', (r) => r.identifier);
  const conditions = groupBy(t.encounter_condition_value_map, 'encounter_id');
  const versionKeys = indexBy(t.versions, 'id', (r) => r.identifier);

  const byVersion = new Map();
  for (const e of t.encounters) {
    const slot = slots.get(e.encounter_slot_id);
    const area = areas.get(e.location_area_id);
    const conds = (conditions.get(e.id) ?? []).map((c) => conditionKeys.get(c.encounter_condition_value_id)).sort();
    const row = {
      pokemon: Number(e.pokemon_id),
      area: areaName(locationNames.get(area.location_id), areaNames.get(area.id), area.identifier),
      method: methods.get(slot.encounter_method_id),
      minLevel: Number(e.min_level),
      maxLevel: Number(e.max_level),
      rate: Number(slot.rarity) || 0,
      conditions: conds,
    };
    const version = versionKeys.get(e.version_id);
    if (!byVersion.has(version)) byVersion.set(version, new Map());
    const bySet = byVersion.get(version);
    const key = [row.pokemon, row.area, row.method, conds.join('+')].join('|');
    const existing = bySet.get(key);
    if (!existing) bySet.set(key, row);
    else {
      existing.minLevel = Math.min(existing.minLevel, row.minLevel);
      existing.maxLevel = Math.max(existing.maxLevel, row.maxLevel);
      existing.rate += row.rate;
    }
  }

  return new Map(
    [...byVersion].map(([version, bySet]) => {
      const merged = new Map();
      for (const row of bySet.values()) {
        const key = [row.pokemon, row.area, row.method].join('|');
        const existing = merged.get(key);
        if (!existing) {
          merged.set(key, { ...row, conditions: [...row.conditions] });
          continue;
        }
        existing.minLevel = Math.min(existing.minLevel, row.minLevel);
        existing.maxLevel = Math.max(existing.maxLevel, row.maxLevel);
        existing.rate = Math.max(existing.rate, row.rate);
        existing.conditions = [...new Set([...existing.conditions, ...row.conditions])].sort();
      }
      const rows = [...merged.values()].map(({ conditions, ...r }) => (conditions.length ? { ...r, conditions } : r));
      return [version, rows];
    }),
  );
}

// the tracker's routes for one game as encounter rows. levels and rate are 0 (unknown), `order` keeps its story
// order, and its "Starter" area becomes gifts so the app's starter pick finds it. names the dex doesn't know
// are returned, never guessed
export function trackerEncounters(entries, pokemonId) {
  const rows = [];
  const unmatched = new Set();
  const seen = new Set();
  entries.forEach((entry, order) => {
    if (entry.type !== 'route' || !Array.isArray(entry.encounters)) return;
    const method = entry.name === 'Starter' ? 'gift' : LISTED_METHOD;
    for (const name of entry.encounters) {
      const pokemon = pokemonId(name);
      if (pokemon === null) {
        unmatched.add(name);
        continue;
      }
      const key = `${entry.name}|${pokemon}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ pokemon, area: entry.name, method, minLevel: 0, maxLevel: 0, rate: 0, order });
    }
  });
  return { rows, unmatched: [...unmatched] };
}

// tracker species names ("nidoranf", "nidoran-female", "wooper-paldea") -> pokeapi pokemon id, through the
// showdown name, pokeapi key and english name (default forms win a shared name)
export function trackerNameLookup(pokemon) {
  const ids = new Map();
  const id = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const p of [...pokemon].sort((a, b) => Number(b.isDefault) - Number(a.isDefault))) {
    for (const name of [p.showdown, p.key, p.name]) if (name && !ids.has(id(name))) ids.set(id(name), p.id);
  }
  return (name) => ids.get(id(name)) ?? ids.get(id(name.replace(/-?female$/, 'f').replace(/-?male$/, 'm'))) ?? null;
}

// ---------- rom hacks from the tracker ----------

const TYPE_NAMES = new Set([
  'normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
]);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const realTypes = (types) => Array.isArray(types) && types.length >= 1 && types.length <= 2 && types.every((t) => TYPE_NAMES.has(t));

// a hack's areas by showdown name, in story order. the tracker lists every area, so the base game's are all replaced
export function hackEncounters(entries, species) {
  const areas = {};
  const unmatched = new Set();
  for (const entry of entries) {
    if (entry.type !== 'route' || !Array.isArray(entry.encounters)) continue;
    const method = entry.name === 'Starter' ? 'gift' : LISTED_METHOD;
    const list = (areas[entry.name] ??= []);
    for (const name of entry.encounters) {
      const s = species(name);
      if (!s) unmatched.add(name);
      else if (!list.some((r) => r.species === s)) list.push({ species: s, method, minLevel: 0, maxLevel: 0, rate: 0 });
    }
  }
  return { file: { replaceAll: true, areas }, unmatched: [...unmatched] };
}

// gym leaders, elite four and champion teams in story order. rivals and villains are left out, since the app has
// no boss kind for them. badges come from the base game's sourced bosses file when it has one (hacks keep them).
// `ignore` is the tracker's per-version boss prefixes: rising ruby and sinking sapphire share one route list
export function hackBosses(entries, league, names, badges, ignore = []) {
  const bosses = [];
  const unmatched = new Set();
  const known = (list, lookup) => list.flatMap((n) => {
    const name = lookup(n);
    if (!name) unmatched.add(n);
    return name ? [name] : [];
  });
  const ids = new Map();
  for (const entry of entries) {
    if (entry.type !== 'gym' || ignore.some((prefix) => entry.value.startsWith(prefix))) continue;
    // champion values are "c", "ca", "ch2" or "ec"; elite four ones are "e1", "e1a" or "ed1"
    const kind = entry.group === 'gym-leader' ? 'gym'
      : entry.group === 'elite-four' ? (/^e?c/.test(entry.value) ? 'champion' : 'elite-four') : null;
    const data = league[entry.value];
    if (!kind || !data?.pokemon?.length) continue;
    const team = data.pokemon.flatMap((p) => {
      const [species] = known([p.name], names.species);
      if (!species) return [];
      const moves = known(p.moves ?? [], names.move);
      const [item] = p.held ? known([p.held], names.item) : [];
      const [ability] = p.ability ? known([p.ability], names.ability) : [];
      return [{ species, level: Number(p.level), ...(moves.length ? { moves } : {}), ...(item ? { item } : {}), ...(ability ? { ability } : {}) }];
    });
    if (!team.length) continue;
    // levels relative to the player (inclement emerald's "-3") can't be stored, so the boss is reported, not guessed
    if (team.some((p) => !Number.isInteger(p.level) || p.level < 1)) {
      unmatched.add(`${entry.boss} (relative levels)`);
      continue;
    }
    const base = slug(entry.boss); // the route's label, since a league name can be wrong ("Bertha (Team D)" under team A)
    const seen = (ids.get(base) ?? 0) + 1; // a boss fought twice (blaze black's caitlin) gets caitlin-2
    ids.set(base, seen);
    const id = seen > 1 ? `${base}-${seen}` : base;
    const badge = kind === 'gym' ? badges.get(base) : undefined;
    bosses.push({
      id, name: entry.boss, kind, types: TYPE_NAMES.has(data.speciality) ? [data.speciality] : [],
      aceLevel: Math.max(...team.map((p) => p.level)), location: entry.name, ...(badge ? { badge } : {}), team,
    });
  }
  return { bosses, unmatched: [...unmatched] };
}

// a hack's changed stats, types and move power/type. bad values in the source (a move type of "50") are
// reported and left out, never fixed by guess
export function hackPatch(patches, names) {
  const problems = [];
  const pokemon = {};
  for (const [key, change] of Object.entries(patches.pokemon ?? {})) {
    const species = names.species(key);
    if (!species) {
      problems.push(`pokemon ${key}: unknown`);
      continue;
    }
    const entry = {};
    if (change.types && realTypes(change.types)) entry.types = change.types;
    else if (change.types) problems.push(`pokemon ${key}: bad types ${change.types}`);
    if (change.stats) entry.stats = Object.fromEntries(Object.entries(change.stats).map(([k, v]) => [k, Number(v)]));
    if (Object.keys(entry).length) pokemon[species] = entry;
  }
  const moves = {};
  for (const [key, change] of Object.entries(patches.move ?? {})) {
    const move = names.move(key);
    if (!move) {
      problems.push(`move ${key}: unknown`);
      continue;
    }
    const entry = {};
    if (change.type && TYPE_NAMES.has(change.type)) entry.type = change.type;
    else if (change.type) problems.push(`move ${key}: bad type ${change.type}`);
    if (change.power !== undefined && Number.isInteger(Number(change.power))) entry.power = Number(change.power);
    // effect text changes aren't something the calc can use, so they're skipped
    if (Object.keys(entry).length) moves[move] = entry;
  }
  return { species: { pokemon }, moves: { moves }, problems };
}

// learn method codes in the learnset files. "reminder", "train" and other rare methods count as other
const LEARN_CODES = { 'level-up': 'L', machine: 'M', tutor: 'T', egg: 'E' };

// per-game learnsets, one file per version group. move names are listed once and referred to by index;
// each pokemon (by pokeapi id) has L: [move, lowest level], M (with the game's tm/hm/tr number in machines),
// T, E and O lists. pokemon rows are in id order so diffs stay small
export function buildLearnsets(t) {
  const groupKeys = indexBy(t.version_groups, 'id', (r) => r.identifier);
  const methods = indexBy(t.pokemon_move_methods, 'id', (r) => LEARN_CODES[r.identifier] ?? 'O');
  const moveNames = english(t.move_names, 'move_id');
  const itemNames = english(t.item_names, 'item_id');
  const machinesByGroup = groupBy(t.machines, 'version_group_id');

  const byGroup = new Map();
  for (const row of t.pokemon_moves) {
    const moveName = moveNames.get(row.move_id);
    if (!moveName) continue;
    if (!byGroup.has(row.version_group_id)) byGroup.set(row.version_group_id, { moves: new Map(), pokemon: new Map() });
    const group = byGroup.get(row.version_group_id);
    if (!group.moves.has(row.move_id)) group.moves.set(row.move_id, group.moves.size);
    const index = group.moves.get(row.move_id);
    const id = Number(row.pokemon_id);
    if (!group.pokemon.has(id)) group.pokemon.set(id, {});
    const entry = group.pokemon.get(id);
    const code = methods.get(row.pokemon_move_method_id);
    entry[code] ??= [];
    if (code === 'L') {
      const level = Number(row.level) || 1;
      const known = entry.L.find((l) => l[0] === index);
      if (known) known[1] = Math.min(known[1], level);
      else entry.L.push([index, level]);
    } else if (!entry[code].includes(index)) entry[code].push(index);
  }

  return new Map([...byGroup].map(([groupId, group]) => {
    const machines = {};
    for (const m of (machinesByGroup.get(groupId) ?? []).sort((a, b) => Number(a.machine_number) - Number(b.machine_number))) {
      const index = group.moves.get(m.move_id);
      const label = itemNames.get(m.item_id);
      if (index !== undefined && label && !(index in machines)) machines[index] = label;
    }
    for (const entry of group.pokemon.values()) entry.L?.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    return [groupKeys.get(groupId), {
      moves: [...group.moves.keys()].map((id) => moveNames.get(id)),
      machines,
      pokemon: [...group.pokemon].sort((a, b) => a[0] - b[0]),
    }];
  }));
}

// showdown's id rule: lowercase letters and digits only ("Farfetch’d" -> "farfetchd")
export const toID = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

const sameStats = (a, b) => Object.keys(a.stats).every((k) => a.stats[k] === b.baseStats[k]);
const sameTypes = (a, b) => a.types.join('/') === b.types.join('/');

// gives each pokeapi entry its showdown name, so teams can store showdown names and still find sprites and stats.
// matched from data, never guessed. steps 2-4 also need the same dex number, base stats and types:
// 1) same id, 2) pokeapi default form = showdown base species, 3) the only such unmatched forme,
// 4) the only forme whose words start the pokeapi words ("M-Mega" / "male-mega", "Original" / "original-cap").
// anything else stays null and is reported
export function attachShowdownNames(pokemon, showdownSpecies) {
  const byId = new Map(showdownSpecies.map((s) => [s.id, s]));
  const used = new Set();
  const claim = (p, s) => {
    p.showdown = s.name;
    used.add(s.id);
  };
  for (const p of pokemon) p.showdown = null;

  for (const p of pokemon) {
    const s = byId.get(toID(p.key));
    if (s && s.num === p.speciesId && !used.has(s.id)) claim(p, s);
  }
  const candidates = (p) =>
    showdownSpecies.filter((x) => x.num === p.speciesId && !used.has(x.id) && sameStats(p, x) && sameTypes(p, x));

  for (const p of pokemon.filter((x) => x.showdown === null && x.isDefault)) {
    const s = candidates(p).find((x) => x.forme === '');
    if (s) claim(p, s);
  }
  for (const p of pokemon.filter((x) => x.showdown === null)) {
    const options = candidates(p);
    if (options.length === 1) claim(p, options[0]);
  }
  for (const p of pokemon.filter((x) => x.showdown === null)) {
    const keyWords = p.key.split('-').slice(-p.key.split('-').length + 1);
    const options = candidates(p).filter((x) => {
      const formeWords = x.forme.toLowerCase().split(/[-\s]+/);
      return x.forme !== '' && formeWords.every((w, i) => keyWords[i]?.startsWith(w));
    });
    if (options.length === 1) claim(p, options[0]);
  }
  return {
    unmatchedPokeapi: pokemon.filter((p) => p.showdown === null).map((p) => p.key),
    unmatchedShowdown: showdownSpecies.filter((s) => !used.has(s.id)).map((s) => s.name),
  };
}

async function loadShowdownSpecies() {
  const { Dex } = await import('@pkmn/sim');
  return Dex.species
    .all()
    .filter((s) => s.num > 0 && s.isNonstandard !== 'CAP' && s.isNonstandard !== 'Custom')
    .map((s) => ({
      id: s.id,
      name: s.name,
      num: s.num,
      forme: s.forme,
      types: s.types.map((t) => t.toLowerCase()),
      baseStats: s.baseStats,
    }));
}

// ---------- io ----------

async function download(url, file, { allowMissing = false } = {}) {
  if (existsSync(file)) return readFile(file);
  const res = await fetch(url, { headers: { 'User-Agent': 'skims-pokelab-build-data' } });
  if (allowMissing && res.status === 404) return null;
  if (!res.ok) throw new Error(`download failed (${res.status}): ${url}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return bytes;
}

// runs fn over items with at most `limit` in flight, keeping order
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

async function loadTables() {
  const dir = path.join(CACHE, `pokeapi-${POKEAPI_REF.slice(0, 7)}`);
  const tables = {};
  await mapLimit(CSV_FILES, 8, async (name) => {
    const bytes = await download(`${CSV_URL}/${name}.csv`, path.join(dir, `${name}.csv`));
    tables[name] = parseCsv(bytes.toString('utf8'));
  });
  return tables;
}

// packs every available sprite into one png grid and records each pokemon's cell index
async function buildSpriteSheet(pokemon) {
  const { default: sharp } = await import('sharp');
  const dir = path.join(CACHE, `sprites-${SPRITES_REF.slice(0, 7)}`);
  const images = await mapLimit(pokemon, 16, (p) =>
    download(`${SPRITE_URL}/${p.id}.png`, path.join(dir, `${p.id}.png`), { allowMissing: true }),
  );
  const shinyImages = await mapLimit(pokemon, 16, (p) =>
    download(`${SPRITE_URL}/shiny/${p.id}.png`, path.join(dir, 'shiny', `${p.id}.png`), { allowMissing: true }),
  );

  // a few sprites are not 96x96, so fit every one into the cell
  const fit = (image) =>
    sharp(image)
      .resize(SPRITE_SIZE, SPRITE_SIZE, { fit: 'contain', kernel: 'nearest', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();

  // the shiny sheet uses the same cells, so one index works for both
  const tiles = [];
  const shinyTiles = [];
  let missingShiny = 0;
  for (let i = 0; i < pokemon.length; i++) {
    if (!images[i]) continue;
    const index = tiles.length;
    pokemon[i].sprite = index;
    const cell = { left: (index % SHEET_COLUMNS) * SPRITE_SIZE, top: Math.floor(index / SHEET_COLUMNS) * SPRITE_SIZE };
    tiles.push({ input: await fit(images[i]), ...cell });
    if (!shinyImages[i]) missingShiny++;
    shinyTiles.push({ input: await fit(shinyImages[i] ?? images[i]), ...cell }); // no shiny sprite: fall back to the normal one
  }

  // forms without their own sprite (koraidon and miraidon ride forms) reuse their species' default sprite
  const defaultSprite = new Map(pokemon.filter((p) => p.isDefault).map((p) => [p.speciesId, p.sprite]));
  for (const p of pokemon) p.sprite ??= defaultSprite.get(p.speciesId) ?? null;
  const missing = pokemon.filter((p) => p.sprite === null).length;

  const rows = Math.ceil(tiles.length / SHEET_COLUMNS);
  const writeSheet = (cells, file) =>
    sharp({
      create: { width: SHEET_COLUMNS * SPRITE_SIZE, height: rows * SPRITE_SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite(cells)
      .png({ compressionLevel: 9 })
      .toFile(path.join(OUT, file));
  await writeSheet(tiles, 'sprites.png');
  await writeSheet(shinyTiles, 'sprites-shiny.png');
  return { size: SPRITE_SIZE, columns: SHEET_COLUMNS, count: tiles.length, missing, missingShiny };
}

// fills in encounters for the TRACKER_GAMES pokeapi has none for, and marks them in games.json
async function addTrackerEncounters(pokemon, games, encounters) {
  const bytes = await download(TRACKER_URL, path.join(CACHE, `tracker-${TRACKER_REF.slice(0, 7)}`, 'routes.json'));
  const routes = JSON.parse(bytes.toString('utf8'));
  const pokemonId = trackerNameLookup(pokemon);
  games.encounterMethods[LISTED_METHOD] = 'Found here (no level or method in the source)';
  for (const [version, key] of Object.entries(TRACKER_GAMES)) {
    if (encounters.get(version)?.length) continue; // pokeapi has real data, which has levels and rates
    assert.ok(Array.isArray(routes[key]), `tracker has no routes for ${key}`);
    const { rows, unmatched } = trackerEncounters(routes[key], pokemonId);
    encounters.set(version, rows);
    const entry = games.versions.find((v) => v.key === version);
    if (entry) entry.hasEncounters = true;
    console.log(`${version}: ${rows.length} tracker encounters${unmatched.length ? `, unmatched: ${unmatched.join(', ')}` : ''}`);
  }
}

// showdown names for the tracker's species, move, item and ability keys; null for names it doesn't know
async function showdownLookups(pokemon) {
  const { Dex } = await import('@pkmn/sim');
  const pokemonId = trackerNameLookup(pokemon);
  const showdownOf = new Map(pokemon.map((p) => [p.id, p.showdown]));
  const from = (table) => (name) => {
    const entry = table.get(name);
    return entry.exists ? entry.name : null;
  };
  return { species: (n) => showdownOf.get(pokemonId(n)) ?? null, move: from(Dex.moves), item: from(Dex.items), ability: from(Dex.abilities) };
}

// writes each TRACKER_HACKS folder's encounters, bosses, species and moves files beside its hand-written manifest
async function writeTrackerHacks(pokemon) {
  const dir = path.join(CACHE, `tracker-${TRACKER_REF.slice(0, 7)}`);
  const load = async (file) => JSON.parse((await download(`${TRACKER_DATA}/${file}`, path.join(dir, file))).toString('utf8'));
  const [routes, league, patches, trackerGames] = await Promise.all(['routes.json', 'league.json', 'patches.json', 'games.json'].map(load));
  const names = await showdownLookups(pokemon);
  const pretty = (folder, file, value) => writeFile(path.join(folder, file), `${JSON.stringify(value, null, 2)}\n`);

  for (const [key, folder] of Object.entries(TRACKER_HACKS)) {
    const out = path.join(ROOT, 'data', 'games', folder);
    const manifest = JSON.parse(await readFile(path.join(out, 'manifest.json'), 'utf8'));
    // the tracker's game entry says where its league and patches live; two versions of a hack share them
    const game = Object.values(trackerGames).find((g) => g.pid === key);
    assert.ok(game, `tracker has no game ${key}`);
    const baseFile = path.join(ROOT, 'data', 'games', manifest.base, 'bosses.json');
    const baseBosses = existsSync(baseFile) ? JSON.parse(await readFile(baseFile, 'utf8')).bosses : [];
    const badges = new Map(baseBosses.flatMap((b) => (b.badge ? [[b.id, b.badge]] : [])));

    const encounters = hackEncounters(routes[key], names.species);
    // shortcut: only the normal difficulty's bosses (radical red's hardcore teams are skipped); add difficultyModes if wanted
    const bosses = hackBosses(routes[key], league[game.lid ?? key] ?? {}, names, badges, game.ignoredBossPrefixes ?? []);
    const patch = hackPatch(patches[game.patchId ?? key] ?? {}, names);
    assert.ok(Object.keys(encounters.file.areas).length > 40, `${folder} areas`);
    if (manifest.overrides.includes('bosses')) assert.ok(bosses.bosses.filter((b) => b.kind === 'gym').length >= 8, `${folder} gyms`);

    await pretty(out, 'encounters.json', { source: TRACKER_SOURCE, ...encounters.file });
    // a hack whose bosses can't all be imported leaves "bosses" out of its manifest, so no partial file is written
    if (manifest.overrides.includes('bosses')) await pretty(out, 'bosses.json', {
      game: folder, verified: false, sources: [TRACKER_SOURCE],
      notes: 'From the nuzlocke tracker, not yet checked against the hack\'s own documentation. Bosses are in the tracker\'s order; ' +
        'a boss with several possible teams has one entry per team. Rivals and villain teams are not included.',
      bosses: bosses.bosses,
    });
    await pretty(out, 'species.json', { source: TRACKER_SOURCE, ...patch.species });
    await pretty(out, 'moves.json', { source: TRACKER_SOURCE, ...patch.moves });
    const skipped = [...encounters.unmatched, ...bosses.unmatched, ...patch.problems];
    console.log(
      `${folder}: ${Object.keys(encounters.file.areas).length} areas, ${bosses.bosses.length} bosses, ` +
        `${Object.keys(patch.species.pokemon).length} species and ${Object.keys(patch.moves.moves).length} move changes` +
        `${skipped.length ? `, skipped: ${skipped.join(', ')}` : ''}`,
    );
  }
}

const write = (file, value) => writeFile(path.join(OUT, file), `${toLines(value)}\n`);

// sanity checks on the real output, so a pokeapi format change fails loudly instead of shipping bad data
function checkOutput(pokemon, games, dexes, encounters, learnsets) {
  const bulbasaur = pokemon.find((p) => p.key === 'bulbasaur');
  assert.deepEqual(bulbasaur.stats, { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 });
  assert.deepEqual(bulbasaur.types, ['grass', 'poison']);
  assert.equal(pokemon.find((p) => p.key === 'raichu-alola').region, 'alola');
  assert.ok(pokemon.length > 1300, 'expected 1300+ pokemon');
  for (const p of pokemon) {
    assert.equal(Object.keys(p.stats).length, 6, `${p.key} stats`);
    assert.ok(p.name && p.types.length, `${p.key} name/types`);
  }
  assert.equal(dexes.find((d) => d.key === 'kanto').species.length, 151);
  const showdown = (key) => pokemon.find((p) => p.key === key).showdown;
  assert.equal(showdown('indeedee-female'), 'Indeedee-F');
  assert.equal(showdown('minior-red-meteor'), 'Minior-Meteor'); // same species, different stats from Minior
  assert.equal(showdown('urshifu-single-strike'), 'Urshifu');
  const names = pokemon.map((p) => p.showdown).filter(Boolean);
  assert.equal(new Set(names).size, names.length, 'two pokemon share a showdown name');
  assert.ok(names.length > 1300, 'expected 1300+ showdown names');
  assert.ok(games.versions.some((v) => v.key === 'scarlet'));
  assert.equal(games.encounterConditions['max-den-rating-1-star'], 'Start a max raid with a difficulty of 1 star.');
  assert.ok(encounters.get('red').length > 0);
  assert.ok(encounters.get('emerald').some((e) => e.area === 'Route 101'), 'area names use location names');
  for (const version of Object.keys(TRACKER_GAMES)) assert.ok(encounters.get(version)?.length > 50, `${version} encounters`);
  // emerald treecko: pound at level 1, cut is hm01
  const emerald = learnsets.get('emerald');
  const treecko = new Map(emerald.pokemon).get(252);
  const index = (name) => emerald.moves.indexOf(name);
  assert.deepEqual(treecko.L.find((l) => l[0] === index('Pound')), [index('Pound'), 1]);
  assert.equal(emerald.machines[index('Cut')], 'HM01');
  assert.ok(learnsets.has('scarlet-violet') && learnsets.has('legends-za'));
}

async function main() {
  console.log(`pokeapi ${POKEAPI_REF.slice(0, 7)}, sprites ${SPRITES_REF.slice(0, 7)}`);
  const t = await loadTables();
  const pokemon = buildPokemon(t);
  const games = buildGames(t);
  const dexes = buildDexes(t);
  const evolutions = buildEvolutions(t);
  const encounters = buildEncounters(t);
  const learnsets = buildLearnsets(t);
  const names = attachShowdownNames(pokemon, await loadShowdownSpecies());
  console.log(`no showdown name (${names.unmatchedPokeapi.length}): ${names.unmatchedPokeapi.join(', ')}`);
  console.log(`showdown species not in pokeapi (${names.unmatchedShowdown.length}): ${names.unmatchedShowdown.join(', ')}`);
  await addTrackerEncounters(pokemon, games, encounters);
  checkOutput(pokemon, games, dexes, encounters, learnsets);
  await writeTrackerHacks(pokemon);

  // clears old output but keeps usage/, the stats snapshot from build-stats-snapshot.mjs
  await mkdir(OUT, { recursive: true });
  for (const entry of await readdir(OUT)) {
    if (entry !== 'usage') await rm(path.join(OUT, entry), { recursive: true, force: true });
  }
  await mkdir(path.join(OUT, 'encounters'), { recursive: true });
  await mkdir(path.join(OUT, 'learnsets'), { recursive: true });
  const sprites = await buildSpriteSheet(pokemon);

  await write('pokemon.json', pokemon);
  await write('games.json', games);
  await write('dexes.json', dexes);
  await write('evolutions.json', evolutions);
  for (const [version, rows] of encounters) await write(`encounters/${version}.json`, rows);
  for (const [group, data] of learnsets) await write(`learnsets/${group}.json`, data);
  await write('meta.json', {
    sources: { pokeapi: POKEAPI_REF, sprites: SPRITES_REF, tracker: TRACKER_REF },
    sprites: { file: 'sprites.png', size: sprites.size, columns: sprites.columns },
  });

  console.log(
    `${pokemon.length} pokemon (${sprites.missing} without sprite, ${sprites.missingShiny} without shiny), ${games.versions.length} versions, ` +
      `${dexes.length} pokedexes, ${evolutions.length} evolutions, encounters for ${encounters.size} versions, ` +
      `learnsets for ${learnsets.size} games`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
