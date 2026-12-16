import { commonSet, parseSpread } from './common-set';
import { PokemonUsage } from './usage';

const usage: PokemonUsage = {
  species: 'Great Tusk', usagePct: 30, rawCount: 1000, viability: 91,
  moves: ['headlongrush', 'rapidspin', 'icespinner', 'stealthrock', 'closecombat'].map((value, i) => ({ value, pct: 90 - i * 10 })),
  items: [{ value: 'heavydutyboots', pct: 28 }, { value: 'boosterenergy', pct: 27 }],
  abilities: [{ value: 'protosynthesis', pct: 100 }],
  spreads: [{ value: 'Other', pct: 40 }, { value: 'Jolly:252/0/4/0/0/252', pct: 15 }],
  tera: [{ value: 'steel', pct: 30 }],
  teammates: [],
  counters: [],
};

describe('common set', () => {
  it('reads a spread in showdown stat order', () => {
    expect(parseSpread('Jolly:252/0/4/0/0/252')).toEqual({ nature: 'Jolly', evs: { hp: 252, atk: 0, def: 4, spa: 0, spd: 0, spe: 252 } });
    expect(parseSpread('Other')).toBeNull();
    expect(parseSpread('Notanature:0/0/0/0/0/0')).toBeNull();
    expect(parseSpread('Adamant:252/252/252/0/0/0')?.evs.def).toBe(6); // clamped to the 510 total
  });

  it('takes the most common choice of each part', () => {
    expect(commonSet(usage, 9)).toEqual({
      moves: ['headlongrush', 'rapidspin', 'icespinner', 'stealthrock'],
      item: 'heavydutyboots',
      ability: 'protosynthesis',
      nature: 'Jolly', // the "Other" bucket is skipped
      evs: { hp: 252, atk: 0, def: 4, spa: 0, spd: 0, spe: 252 },
      tera: 'Steel',
    });
  });

  it('leaves out what the generation lacks', () => {
    const set = commonSet(usage, 2);
    expect(set.nature).toBeNull();
    expect(set.tera).toBeNull();
  });
});
