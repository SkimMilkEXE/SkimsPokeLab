import { DEFAULT_SETTINGS, readSettings } from './settings';
import { pickCutoff } from './usage';

describe('readSettings', () => {
  it('falls back to the defaults for missing or broken settings', () => {
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('nonsense')).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ cutoff: 'best', minBattles: 'lots', weights: { synergy: NaN }, theme: 'neon', checkUpdates: 'yes', dyslexiaFont: 1 })).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toEqual({ cutoff: 'second', minBattles: 500, weights: { synergy: 1, threats: 1, roles: 1, types: 1, usage: 1 }, theme: 'system', checkUpdates: true, dyslexiaFont: false, trainerName: '' });
  });

  it('keeps valid values and clamps out-of-range ones', () => {
    const read = readSettings({ cutoff: 'all', minBattles: 120.6, weights: { synergy: 2, usage: 9, roles: -1 }, theme: 'dark', checkUpdates: false, dyslexiaFont: true, trainerName: '  Brendan  ' });
    expect(read).toEqual({ cutoff: 'all', minBattles: 121, weights: { synergy: 2, threats: 1, roles: 0, types: 1, usage: 3 }, theme: 'dark', checkUpdates: false, dyslexiaFont: true, trainerName: 'Brendan' });
  });
});

describe('pickCutoff', () => {
  const cutoffs = [0, 1500, 1695, 1825];

  it('picks the cutoff for each choice', () => {
    expect(pickCutoff(cutoffs)).toBe(1695);
    expect(pickCutoff(cutoffs, 'highest')).toBe(1825);
    expect(pickCutoff(cutoffs, 'all')).toBe(0);
    expect(pickCutoff([], 'all')).toBeNull();
  });
});
