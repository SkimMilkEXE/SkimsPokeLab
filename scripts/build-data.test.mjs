// tests for the pure parts of build-data.mjs. run with: npm run test:scripts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaName, buildEncounters, buildEvolutions, parseCsv, toLines } from './build-data.mjs';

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
