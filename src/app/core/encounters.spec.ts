import { Encounter, familyOf, versionExclusives, whereToCatch } from './encounters';

const row = (pokemon: number, area: string, minLevel: number): Encounter =>
  ({ pokemon, area, method: 'walk', minLevel, maxLevel: minLevel + 2, rate: 20 });

// hoenn: treecko line, seedot line (ruby), lotad line (sapphire), zigzagoon in both, plus a form with its own id
const EVOLUTIONS = [
  { species: 253, from: 252, chain: 1 }, { species: 254, from: 253, chain: 1 },
  { species: 271, from: 270, chain: 2 }, // lombre from lotad
  { species: 274, from: 273, chain: 3 }, // nuzleaf from seedot
];
const family = familyOf(EVOLUTIONS);
const speciesOf = (pokemon: number) => (pokemon === 10001 ? 263 : pokemon); // 10001: a form of zigzagoon

describe('versionExclusives', () => {
  const ruby = { name: 'Ruby', rows: [row(273, 'Route 102', 3), row(263, 'Route 101', 2)] };
  const sapphire = { name: 'Sapphire', rows: [row(270, 'Route 102', 3), row(10001, 'Route 101', 2)] };
  const marks = versionExclusives(ruby, sapphire, speciesOf, family);

  it('marks whole families, both ways round', () => {
    expect(marks.get(family(274))).toEqual({ kind: 'mine', label: 'Only in Ruby' }); // nuzleaf, caught as seedot
    expect(marks.get(family(271))).toEqual({ kind: 'partner', label: 'Sapphire only' });
    expect(marks.has(family(263))).toBe(false); // in both, once through a form
  });

  it('marks nothing when one side has no encounter data', () => {
    expect(versionExclusives(ruby, { name: 'Sapphire', rows: [] }, speciesOf, family).size).toBe(0);
  });
});

describe('whereToCatch', () => {
  const rows = [row(252, 'Route 101', 5), row(252, 'Littleroot Town', 5), row(263, 'Route 101', 2)];

  it('lists its own encounters, lowest level first', () => {
    expect(whereToCatch(rows, 263, 263, EVOLUTIONS, (s) => s)).toEqual({ via: null, rows: [row(263, 'Route 101', 2)] });
  });

  it('points at the nearest earlier stage that can be caught', () => {
    const sceptile = whereToCatch(rows, 254, 254, EVOLUTIONS, (s) => s);
    expect(sceptile.via).toBe(252);
    expect(sceptile.rows.map((r) => r.area)).toEqual(['Littleroot Town', 'Route 101']);
  });

  it('is empty when nothing in the family is caught', () => {
    expect(whereToCatch(rows, 274, 274, EVOLUTIONS, (s) => s)).toEqual({ via: null, rows: [] });
  });
});
