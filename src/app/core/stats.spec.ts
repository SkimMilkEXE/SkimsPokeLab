import { Dex } from '@pkmn/sim';
import { StatTable } from './models';
import { calcStats, evTotal, findNature, NATURES, setEv, setIv, STAT_PRESETS } from './stats';

const garchomp: StatTable = { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 };
const perfect: StatTable = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
const jollySpread: StatTable = { hp: 0, atk: 252, def: 0, spa: 0, spd: 4, spe: 252 };
const none: StatTable = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

describe('calcStats', () => {
  it('matches known jolly garchomp numbers at level 100 and 50', () => {
    expect(calcStats(garchomp, perfect, jollySpread, 100, findNature('Jolly'))).toEqual({
      hp: 357, atk: 359, def: 226, spa: 176, spd: 207, spe: 333,
    });
    expect(calcStats(garchomp, perfect, jollySpread, 50, findNature('Jolly')).spe).toBe(169);
    expect(calcStats(garchomp, perfect, none, 50, null).hp).toBe(183);
  });

  it('handles level 1 and shedinja', () => {
    expect(calcStats(garchomp, perfect, none, 1, null).hp).toBe(13);
    expect(calcStats({ ...garchomp, hp: 1 }, perfect, jollySpread, 100, null, true).hp).toBe(1);
  });

  it('applies 1.1 and 0.9 and ignores neutral natures', () => {
    const adamant = calcStats(garchomp, perfect, none, 100, findNature('Adamant'));
    const neutral = calcStats(garchomp, perfect, none, 100, findNature('Hardy'));
    expect(adamant.atk).toBe(Math.floor(neutral.atk * 1.1));
    expect(adamant.spa).toBe(Math.floor(neutral.spa * 0.9));
    expect(neutral).toEqual(calcStats(garchomp, perfect, none, 100, null));
  });
});

describe('ev and iv limits', () => {
  it('caps a stat at 252 and the total at 510', () => {
    expect(setEv(none, 'atk', 300).atk).toBe(252);
    const full = { ...none, atk: 252, spe: 252 };
    expect(setEv(full, 'hp', 100).hp).toBe(6);
    expect(evTotal(setEv(full, 'hp', 100))).toBe(510);
    expect(setEv(none, 'hp', -5).hp).toBe(0);
  });

  it('keeps ivs between 0 and 31', () => {
    expect(setIv(perfect, 'spe', 40).spe).toBe(31);
    expect(setIv(perfect, 'spe', -1).spe).toBe(0);
  });

  it('presets stay legal and trick room clears speed', () => {
    for (const preset of STAT_PRESETS) {
      const { evs } = preset.apply(jollySpread, perfect);
      expect(evTotal(evs)).toBeLessThanOrEqual(510);
    }
    const tr = STAT_PRESETS.find((p) => p.label.startsWith('0 Spe'))!.apply(jollySpread, perfect);
    expect(tr.evs.spe).toBe(0);
    expect(tr.ivs.spe).toBe(0);
  });
});

describe('NATURES', () => {
  it('matches showdown', () => {
    const showdown = Dex.natures.all().map((n) => ({ name: n.name, plus: n.plus ?? null, minus: n.minus ?? null }));
    expect(NATURES).toEqual(showdown);
  });
});
