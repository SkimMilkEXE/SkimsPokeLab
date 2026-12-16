import { TypeChart } from './analysis';
import { defenseGroups, orderedTypes, pairMultiplier, typeProfile } from './type-explorer';

// a slice of the real chart: water, grass, ground, electric, flying
const chart: TypeChart = {
  water: { water: 0.5, grass: 0.5, ground: 2, electric: 1, flying: 1 },
  grass: { water: 2, grass: 0.5, ground: 2, electric: 1, flying: 0.5 },
  ground: { water: 1, grass: 0.5, ground: 1, electric: 2, flying: 0 },
  electric: { water: 2, grass: 0.5, ground: 0, electric: 0.5, flying: 2 },
  flying: { water: 1, grass: 2, ground: 1, electric: 0.5, flying: 1 },
};

describe('type explorer', () => {
  it('lists types in game order', () => {
    expect(orderedTypes(chart)).toEqual(['water', 'electric', 'grass', 'ground', 'flying']);
  });

  it('profiles one type attacking and defending', () => {
    expect(typeProfile(chart, 'electric')).toEqual({
      attacks: { strong: ['water', 'flying'], resisted: ['electric', 'grass'], none: ['ground'] },
      defends: { weak: ['ground'], resists: ['electric', 'flying'], immune: [] },
    });
  });

  it('multiplies both types of a pair, and treats a doubled type as one', () => {
    expect(pairMultiplier(chart, 'grass', 'water', 'ground')).toBe(4);
    expect(pairMultiplier(chart, 'electric', 'water', 'ground')).toBe(0);
    expect(pairMultiplier(chart, 'grass', 'water', 'water')).toBe(2);
  });

  it('groups every attacking type by multiplier, highest first', () => {
    expect(defenseGroups(chart, ['water', 'ground'])).toEqual([
      { multiplier: 4, types: ['grass'] },
      { multiplier: 1, types: ['water', 'ground', 'flying'] },
      { multiplier: 0, types: ['electric'] },
    ]);
  });
});
