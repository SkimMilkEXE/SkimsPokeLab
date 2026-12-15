import { Dex } from '@pkmn/sim';
import { chartFromShowdown, chartTypes, coverage, effectiveness, matchupGrid, multiplierLabel } from './analysis';

// the same chart the app builds, straight from showdown's data
const chartFor = (gen: number) => chartFromShowdown(Dex.forGen(gen).types.all().filter((t) => !t.isNonstandard));

describe('type chart', () => {
  it('is generation-correct', () => {
    expect(chartTypes(chartFor(9)).length).toBe(18);
    expect(chartTypes(chartFor(5))).not.toContain('fairy');
    expect(chartTypes(chartFor(1)).length).toBe(15); // no dark, steel or fairy
    expect(chartFor(1)['ghost']['psychic']).toBe(0); // the gen 1 bug
    expect(chartFor(5)['dark']['steel']).toBe(0.5); // steel lost this resistance in gen 6
    expect(chartFor(6)['dark']['steel']).toBe(1);
  });

  it('multiplies dual types and applies abilities', () => {
    const chart = chartFor(9);
    expect(effectiveness(chart, 'ice', ['dragon', 'ground'])).toBe(4);
    expect(effectiveness(chart, 'ground', ['water', 'electric'])).toBe(2);
    expect(effectiveness(chart, 'ground', ['water', 'electric'], 'Levitate')).toBe(0);
    expect(effectiveness(chart, 'fire', ['normal'], 'Thick Fat')).toBe(0.5);
    expect(effectiveness(chart, 'water', ['ground'], 'Storm Drain', 4)).toBe(2); // no immunity before gen 5
    expect(effectiveness(chartFor(2), 'ground', ['electric'], 'Levitate', 2)).toBe(2); // no abilities before gen 3
  });
});

describe('matchupGrid and coverage', () => {
  const chart = chartFor(9);

  it('counts weaknesses and resistances per attacking type', () => {
    const team = [{ types: ['dragon', 'ground'], ability: 'Rough Skin' }, { types: ['electric', 'water'], ability: 'Levitate' }];
    const ground = matchupGrid(chart, team, 9).find((r) => r.attack === 'ground');
    expect(ground).toEqual({ attack: 'ground', multipliers: [1, 0], weak: 0, resist: 1 }); // garchomp is neutral, levitate is immune
    const ice = matchupGrid(chart, team, 9).find((r) => r.attack === 'ice');
    expect(ice?.multipliers).toEqual([4, 0.5]);
    expect(matchupGrid(chart, team, 9).find((r) => r.attack === 'fairy')).toMatchObject({ multipliers: [2, 1], weak: 1, resist: 0 });
  });

  it('finds the best hit on each type', () => {
    const rows = coverage(chart, ['ground', 'dragon', 'ground']);
    expect(rows.find((r) => r.defending === 'steel')).toEqual({ defending: 'steel', best: 2, superEffective: ['ground'] });
    expect(rows.find((r) => r.defending === 'flying')?.best).toBe(1);
    expect(rows.find((r) => r.defending === 'fairy')?.best).toBe(1); // ground is neutral, dragon does nothing
    expect(coverage(chart, [])[0].best).toBe(0);
  });

  it('labels multipliers for the grid', () => {
    expect([4, 2, 1, 0.5, 0.25, 0].map(multiplierLabel)).toEqual(['4×', '2×', '', '½', '¼', '0']);
  });
});
