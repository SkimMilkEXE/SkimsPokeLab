// tests for the pure parts of build-data.mjs. run with: npm run test:scripts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  areaName, attachShowdownNames, buildEncounters, buildEvolutions, buildLearnsets, hackBosses, hackEncounters, hackPatch, parseCsv, toLines,
  trackerEncounters, trackerNameLookup,
} from './build-data.mjs';

test('parseCsv handles quotes, escaped quotes, commas and newlines', () => {
  const rows = parseCsv('﻿id,text\r\n1,plain\r\n2,"a, ""b""\nc"\n3,\n');
  assert.deepEqual(rows, [
    { id: '1', text: 'plain' },
    { id: '2', text: 'a, "b"\nc' },
    { id: '3', text: '' },
  ]);
});

test('toLines puts one record per line and still parses back', () => {
  const value = { list: [{ a: 1 }, { a: 2 }], name: 'x' };
  const text = toLines(value);
  assert.equal(text, '{\n"list": [\n{"a":1},\n{"a":2}\n],\n"name": "x"\n}');
  assert.deepEqual(JSON.parse(text), value);
  assert.equal(toLines([]), '[]');
});

test('areaName prefers the location name and keeps the sub-area', () => {
  assert.equal(areaName('Route 101', 'Road 101', ''), 'Route 101');
  assert.equal(areaName('Victory Road', 'Victory Road (B1F)', 'b1f'), 'Victory Road (B1F)');
  assert.equal(areaName(undefined, undefined, 'mystery-zone'), 'mystery-zone');
});

// tiny tables: pikachu on one route, two slots (rates add), plus raid den rows that differ only by star rating
const encounterTables = () => ({
  versions: [{ id: '1', identifier: 'sword' }],
  encounter_methods: [{ id: '1', identifier: 'walk' }, { id: '2', identifier: 'max-raid' }],
  encounter_slots: [
    { id: '1', encounter_method_id: '1', rarity: '20' },
    { id: '2', encounter_method_id: '1', rarity: '10' },
    { id: '3', encounter_method_id: '2', rarity: '5' },
    { id: '4', encounter_method_id: '2', rarity: '15' },
  ],
  location_areas: [{ id: '1', location_id: '1', identifier: '' }, { id: '2', location_id: '2', identifier: 'den-a' }],
  location_names: [
    { location_id: '1', local_language_id: '9', name: 'Route 1' },
    { location_id: '2', local_language_id: '9', name: 'Bridge Field' },
  ],
  location_area_prose: [{ location_area_id: '2', local_language_id: '9', name: 'Bridge Field (Den A)' }],
  encounter_condition_values: [{ id: '1', identifier: 'star-1' }, { id: '2', identifier: 'star-5' }],
  encounter_condition_value_map: [
    { encounter_id: '3', encounter_condition_value_id: '1' },
    { encounter_id: '4', encounter_condition_value_id: '2' },
  ],
  encounters: [
    { id: '1', version_id: '1', location_area_id: '1', encounter_slot_id: '1', pokemon_id: '25', min_level: '3', max_level: '4' },
    { id: '2', version_id: '1', location_area_id: '1', encounter_slot_id: '2', pokemon_id: '25', min_level: '5', max_level: '5' },
    { id: '3', version_id: '1', location_area_id: '2', encounter_slot_id: '3', pokemon_id: '25', min_level: '15', max_level: '20' },
    { id: '4', version_id: '1', location_area_id: '2', encounter_slot_id: '4', pokemon_id: '25', min_level: '55', max_level: '60' },
  ],
});

test('buildEncounters sums slots and merges condition variants', () => {
  const rows = buildEncounters(encounterTables()).get('sword');
  assert.deepEqual(rows, [
    { pokemon: 25, area: 'Route 1', method: 'walk', minLevel: 3, maxLevel: 5, rate: 30 },
    { pokemon: 25, area: 'Bridge Field (Den A)', method: 'max-raid', minLevel: 15, maxLevel: 60, rate: 15, conditions: ['star-1', 'star-5'] },
  ]);
});

test('buildEvolutions names ids, camelCases columns and keeps only set flags', () => {
  const empty = { item_names: [], move_names: [], location_names: [], types: [], regions: [], pokemon_forms: [] };
  const [record] = buildEvolutions({
    ...empty,
    pokemon_species: [{ id: '136', evolves_from_species_id: '133', evolution_chain_id: '67' }],
    evolution_triggers: [{ id: '3', identifier: 'use-item' }],
    item_names: [{ item_id: '82', local_language_id: '9', name: 'Fire Stone' }],
    version_groups: [{ id: '1', identifier: 'red-blue' }],
    pokemon_evolution: [{
      id: '1', evolved_species_id: '136', evolution_trigger_id: '3', version_group_id: '1', is_default: '1',
      trigger_item_id: '82', minimum_level: '', turn_upside_down: '0', time_of_day: '',
    }],
  });
  assert.deepEqual(record, {
    species: 136, from: 133, chain: 67, trigger: 'use-item', versionGroup: 'red-blue', isDefault: true, triggerItem: 'Fire Stone',
  });
});

test('attachShowdownNames matches by id, base form, stats and abbreviated words, never by guess', () => {
  const stats = (n) => ({ hp: n, atk: n, def: n, spa: n, spd: n, spe: n });
  const poke = (key, speciesId, n, types, isDefault) => ({ key, speciesId, stats: stats(n), types, isDefault });
  const show = (name, num, forme, n, types) => ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, ''), name, num, forme, baseStats: stats(n), types });
  const pokemon = [
    poke('raichu-alola', 26, 60, ['electric', 'psychic'], false),
    poke('indeedee-male', 876, 70, ['psychic', 'normal'], true),
    poke('indeedee-female', 876, 71, ['psychic', 'normal'], false),
    poke('minior-red-meteor', 774, 60, ['rock', 'flying'], true),
    poke('minior-red', 774, 100, ['rock', 'flying'], false),
    poke('meowstic-male-mega', 678, 90, ['psychic'], false),
    poke('koraidon', 1007, 100, ['fighting', 'dragon'], true),
    poke('koraidon-limited-build', 1007, 100, ['fighting', 'dragon'], false), // showdown has no ride forms
  ];
  const result = attachShowdownNames(pokemon, [
    show('Raichu-Alola', 26, 'Alola', 60, ['electric', 'psychic']),
    show('Indeedee', 876, '', 70, ['psychic', 'normal']),
    show('Indeedee-F', 876, 'F', 71, ['psychic', 'normal']),
    show('Minior', 774, '', 100, ['rock', 'flying']),
    show('Minior-Meteor', 774, 'Meteor', 60, ['rock', 'flying']),
    show('Meowstic-M-Mega', 678, 'M-Mega', 90, ['psychic']),
    show('Meowstic-F-Mega', 678, 'F-Mega', 90, ['psychic']),
    show('Koraidon', 1007, '', 100, ['fighting', 'dragon']),
  ]);
  assert.deepEqual(pokemon.map((p) => p.showdown), [
    'Raichu-Alola', 'Indeedee', 'Indeedee-F', 'Minior-Meteor', 'Minior', 'Meowstic-M-Mega', 'Koraidon', null,
  ]);
  assert.deepEqual(result.unmatchedShowdown, ['Meowstic-F-Mega']);
});

test('buildLearnsets indexes moves, keeps the lowest level and names the machines', () => {
  const t = {
    version_groups: [{ id: '5', identifier: 'emerald' }],
    pokemon_move_methods: [{ id: '1', identifier: 'level-up' }, { id: '2', identifier: 'egg' }, { id: '4', identifier: 'machine' }, { id: '13', identifier: 'reminder' }],
    move_names: [
      { move_id: '1', local_language_id: '9', name: 'Pound' }, { move_id: '15', local_language_id: '9', name: 'Cut' },
      { move_id: '71', local_language_id: '9', name: 'Absorb' },
    ],
    item_names: [{ item_id: '397', local_language_id: '9', name: 'HM01' }],
    machines: [{ machine_number: '101', version_group_id: '5', item_id: '397', move_id: '15' }],
    pokemon_moves: [
      { pokemon_id: '252', version_group_id: '5', move_id: '71', pokemon_move_method_id: '1', level: '21' },
      { pokemon_id: '252', version_group_id: '5', move_id: '1', pokemon_move_method_id: '1', level: '1' },
      { pokemon_id: '252', version_group_id: '5', move_id: '71', pokemon_move_method_id: '1', level: '6' },
      { pokemon_id: '252', version_group_id: '5', move_id: '15', pokemon_move_method_id: '4', level: '0' },
      { pokemon_id: '252', version_group_id: '5', move_id: '1', pokemon_move_method_id: '13', level: '0' },
      { pokemon_id: '1', version_group_id: '5', move_id: '999', pokemon_move_method_id: '2', level: '0' }, // unnamed move skipped
    ],
  };
  const emerald = buildLearnsets(t).get('emerald');
  assert.deepEqual(emerald.moves, ['Absorb', 'Pound', 'Cut']);
  assert.deepEqual(emerald.machines, { 2: 'HM01' });
  assert.deepEqual(emerald.pokemon, [[252, { L: [[1, 1], [0, 6]], M: [2], O: [1] }]]);
});

test('trackerNameLookup matches the tracker spellings through showdown names, keys and english names', () => {
  const lookup = trackerNameLookup([
    { id: 29, key: 'nidoran-f', name: 'Nidoran♀', showdown: 'Nidoran-F', isDefault: true },
    { id: 32, key: 'nidoran-m', name: 'Nidoran♂', showdown: 'Nidoran-M', isDefault: true },
    { id: 194, key: 'wooper', name: 'Wooper', showdown: 'Wooper', isDefault: true },
    { id: 10253, key: 'wooper-paldea', name: 'Wooper', showdown: 'Wooper-Paldea', isDefault: false },
  ]);
  assert.equal(lookup('nidoranf'), 29);
  assert.equal(lookup('nidoran-female'), 29);
  assert.equal(lookup('nidoran-male'), 32);
  assert.equal(lookup('wooper'), 194); // the default form wins the shared english name
  assert.equal(lookup('wooper-paldea'), 10253);
  assert.equal(lookup('missingno'), null);
});

test('trackerEncounters keeps story order, turns the starter area into gifts and skips gyms', () => {
  const ids = { piplup: 393, chimchar: 390, starly: 396, bidoof: 399 };
  const { rows, unmatched } = trackerEncounters([
    { type: 'route', name: 'Starter', encounters: ['piplup', 'chimchar'] },
    { type: 'gym', name: 'Oreburgh Gym', boss: 'Roark' },
    { type: 'route', name: 'Route 201', encounters: ['starly', 'bidoof', 'starly', 'fakemon'] },
  ], (name) => ids[name] ?? null);
  assert.deepEqual(rows, [
    { pokemon: 393, area: 'Starter', method: 'gift', minLevel: 0, maxLevel: 0, rate: 0, order: 0 },
    { pokemon: 390, area: 'Starter', method: 'gift', minLevel: 0, maxLevel: 0, rate: 0, order: 0 },
    { pokemon: 396, area: 'Route 201', method: 'listed', minLevel: 0, maxLevel: 0, rate: 0, order: 2 },
    { pokemon: 399, area: 'Route 201', method: 'listed', minLevel: 0, maxLevel: 0, rate: 0, order: 2 },
  ]);
  assert.deepEqual(unmatched, ['fakemon']);
});
// fake showdown lookups: known names title-cased, anything with "fake" unknown
const proper = (n) => (n.includes('fake') ? null : n.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '));
const NAMES = { species: proper, move: proper, item: proper, ability: proper };

test('hackEncounters keeps story order, merges repeats and reports unknown species', () => {
  const { file, unmatched } = hackEncounters([
    { type: 'route', name: 'Starter', encounters: ['piplup'] },
    { type: 'gym', name: 'Route 201', value: 'b1' },
    { type: 'route', name: 'Route 201', encounters: ['starly', 'fakemon', 'starly'] },
  ], NAMES.species);
  assert.equal(file.replaceAll, true);
  assert.deepEqual(Object.keys(file.areas), ['Starter', 'Route 201']);
  assert.equal(file.areas.Starter[0].method, 'gift');
  assert.deepEqual(file.areas['Route 201'], [{ species: 'Starly', method: 'listed', minLevel: 0, maxLevel: 0, rate: 0 }]);
  assert.deepEqual(unmatched, ['fakemon']);
});

test('hackBosses keeps gyms, elite four and champion, with base badges and real names only', () => {
  const entries = [
    { type: 'gym', name: 'Route 201', value: 'b1', group: 'rival', boss: 'Barry' },
    { type: 'gym', name: 'Oreburgh Gym', value: '1', group: 'gym-leader', boss: 'Roark' },
    { type: 'gym', name: 'League', value: 'e1a', group: 'elite-four', boss: 'Aaron (Team A)' },
    { type: 'gym', name: 'League', value: 'ca', group: 'elite-four', boss: 'Cynthia (Team A)' },
  ];
  const mon = (name, level) => ({ name, level: String(level), moves: ['rock-tomb', 'fake-move'], ability: 'sturdy', held: 'fake-item' });
  const league = {
    b1: { pokemon: [mon('piplup', 5)] },
    1: { speciality: 'rock', pokemon: [mon('onix', 15), mon('cranidos', 16)] },
    e1a: { speciality: 'bug', pokemon: [mon('drapion', 72)] },
    ca: { speciality: '', pokemon: [mon('garchomp', 78)] },
  };
  const { bosses, unmatched } = hackBosses(entries, league, NAMES, new Map([['roark', 'Coal Badge']]));
  assert.deepEqual(bosses.map((b) => `${b.id}:${b.kind}:${b.badge ?? '-'}:${b.aceLevel}`), [
    'roark:gym:Coal Badge:16', 'aaron-team-a:elite-four:-:72', 'cynthia-team-a:champion:-:78',
  ]);
  assert.deepEqual(bosses[0].team[0], { species: 'Onix', level: 15, moves: ['Rock Tomb'], ability: 'Sturdy' });
  assert.deepEqual(bosses[2].types, []);
  assert.deepEqual(unmatched.sort(), ['fake-item', 'fake-move']);
});

test('hackPatch keeps real types and numbers and reports bad source values', () => {
  const { species, moves, problems } = hackPatch({
    pokemon: { altaria: { types: ['dragon', 'fairy'], stats: { spa: 90 } }, fakemon: { types: ['fire'] } },
    move: { cut: { power: '60', type: 'grass', effect: 'text' }, 'disarming-voice': { type: '50' }, scald: { effect: 'text' } },
  }, NAMES);
  assert.deepEqual(species.pokemon, { Altaria: { types: ['dragon', 'fairy'], stats: { spa: 90 } } });
  assert.deepEqual(moves.moves, { Cut: { type: 'grass', power: 60 } });
  assert.deepEqual(problems, ['pokemon fakemon: unknown', 'move disarming-voice: bad type 50']);
});

test('hackBosses skips the other version, numbers repeat fights, spots every champion label and skips relative levels', () => {
  const gym = (value, boss, group = 'gym-leader') => ({ type: 'gym', name: 'Somewhere', value, group, boss });
  const entries = [
    gym('1', 'Roxanne'), gym('saph1', 'Archie'), gym('e1', 'Caitlin', 'elite-four'), gym('e2', 'Caitlin', 'elite-four'),
    gym('ec', 'Gary', 'elite-four'), gym('ch2', 'Alder', 'elite-four'), gym('9', 'Brock Rematch'),
  ];
  const team = (level) => ({ pokemon: [{ name: 'onix', level: String(level) }] });
  const league = { 1: team(12), saph1: team(20), e1: team(50), e2: team(55), ec: team(60), ch2: team(62), 9: team(-2) };
  const { bosses, unmatched } = hackBosses(entries, league, NAMES, new Map(), ['saph']);
  assert.deepEqual(bosses.map((b) => `${b.id}:${b.kind}`), [
    'roxanne:gym', 'caitlin:elite-four', 'caitlin-2:elite-four', 'gary:champion', 'alder:champion',
  ]);
  assert.deepEqual(unmatched, ['Brock Rematch (relative levels)']);
});
