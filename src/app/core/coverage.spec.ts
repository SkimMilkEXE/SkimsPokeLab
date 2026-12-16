import { TypeChart } from './analysis';
import { allTypings, bestHit, bucketCounts, introducedIn, suggestTypes, walls } from './coverage';

// a slice of the real chart: water, grass, ground, electric, flying
const chart: TypeChart = {
  water: { water: 0.5, grass: 0.5, ground: 2, electric: 1, flying: 1 },
  grass: { water: 2, grass: 0.5, ground: 2, electric: 1, flying: 0.5 },
  ground: { water: 1, grass: 0.5, ground: 1, electric: 2, flying: 0 },
  electric: { water: 2, grass: 0.5, ground: 0, electric: 0.5, flying: 2 },
  flying: { water: 1, grass: 2, ground: 1, electric: 0.5, flying: 1 },
};

describe('coverage', () => {
  it('keeps the best multiplier and every attack that gets it', () => {
    expect(bestHit(chart, ['electric', 'grass'], ['water', 'ground'])).toEqual({ types: ['water', 'ground'], multiplier: 4, by: ['grass'] });
    expect(bestHit(chart, ['water', 'grass'], ['ground'])).toEqual({ types: ['ground'], multiplier: 2, by: ['water', 'grass'] });
    expect(bestHit(chart, [], ['water']).multiplier).toBe(0);
  });

  it('lists every single type and unique pair, and counts them by bucket', () => {
    const typings = allTypings(chart);
    expect(typings.length).toBe(15); // 5 singles + 10 pairs
    expect(typings[1]).toEqual(['water', 'electric']);
    const counts = bucketCounts(typings.map((t) => bestHit(chart, ['electric'], t)));
    expect(counts.immune).toBe(5); // everything part ground
    expect(counts.super + counts.neutral + counts.resisted + counts.immune).toBe(15);
  });

  it('suggests the type that fixes the most walls first', () => {
    const found = suggestTypes(chart, ['electric']);
    expect(found.map((s) => s.type)).not.toContain('electric');
    expect(found[0].wallsFixed).toBeGreaterThan(0);
    expect(found.map((s) => s.wallsFixed)).toEqual([...found.map((s) => s.wallsFixed)].sort((a, b) => b - a));
  });

  it('dates regional forms by their region', () => {
    expect(introducedIn({ generation: 1, region: 'alola' })).toBe(7);
    expect(introducedIn({ generation: 4, region: null })).toBe(4);
  });

  it('finds real walls, counting abilities and wonder guard', () => {
    const mons = [
      { id: 1, name: 'Quagsire', types: ['water', 'ground'], abilities: [{ name: 'Water Absorb' }], bst: 430 },
      { id: 2, name: 'Rotom-Wash', types: ['electric', 'water'], abilities: [{ name: 'Levitate' }], bst: 520 },
      { id: 3, name: 'Shedinja', types: ['water'], abilities: [{ name: 'Wonder Guard' }], bst: 236 },
      { id: 4, name: 'Pelipper', types: ['water', 'flying'], abilities: [{ name: 'Drizzle' }], bst: 440 },
    ];
    expect(walls(chart, ['electric'], mons).map((w) => [w.pokemon.name, w.multiplier, w.ability])).toEqual([['Quagsire', 0, null]]);
    // ground is neutral on water-type shedinja, so only wonder guard makes it a wall
    expect(walls(chart, ['ground'], mons).map((w) => [w.pokemon.name, w.ability])).toEqual([
      ['Rotom-Wash', 'Levitate'], ['Pelipper', null], ['Shedinja', 'Wonder Guard'],
    ]);
  });
});
