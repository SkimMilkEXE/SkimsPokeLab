import * as lib from '@smogon/calc';
import { applyPreset, calcKnows, calcMoves, CalcField, CalcSide } from './calc';
import { newMember } from './members';
import { TeamMember } from './models';

const NO_SCREENS = { reflect: false, lightScreen: false };
const FIELD: CalcField = { weather: null, terrain: null, doubles: false, crit: false };
const side = (member: TeamMember, extra: Partial<CalcSide> = {}): CalcSide => ({ member, tera: false, screens: NO_SCREENS, ...extra });

const kingambit: TeamMember = {
  ...newMember(0, 'Kingambit', 'Supreme Overlord', 'competitive'),
  nature: 'Adamant', moves: ['Kowtow Cleave', 'Sucker Punch', 'Swords Dance', ''], evs: { hp: 0, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
};
const gholdengo: TeamMember = { ...newMember(1, 'Gholdengo', 'Good as Gold', 'competitive'), teraType: 'Fighting' };

describe('calcMoves', () => {
  it('matches showdown numbers and skips empty move slots', () => {
    const rows = calcMoves(lib, 9, side(kingambit), side(gholdengo), FIELD);
    expect(rows.map((r) => r.move)).toEqual(['Kowtow Cleave', 'Sucker Punch', 'Swords Dance']);
    expect(rows[1]).toMatchObject({ kind: 'damage', min: 85.7, max: 101.5, ko: '6.3% chance to OHKO' });
    expect(rows[1].desc).toContain('252+ Atk Kingambit Sucker Punch vs. 0 HP / 0 Def Gholdengo: 270-320 (85.7 - 101.5%)');
  });

  it('gives status moves a row without ko text', () => {
    expect(calcMoves(lib, 9, side(kingambit), side(gholdengo), FIELD)[2]).toMatchObject({ kind: 'none', desc: 'Status move', ko: '' });
  });

  it('applies screens, crits and tera on the defending side', () => {
    const plain = calcMoves(lib, 9, side(kingambit), side(gholdengo), FIELD)[0];
    const reflect = calcMoves(lib, 9, side(kingambit), side(gholdengo, { screens: { reflect: true, lightScreen: false } }), FIELD)[0];
    expect(reflect.max).toBeLessThan(plain.max);
    expect(reflect.desc).toContain('through Reflect');
    const tera = calcMoves(lib, 9, side(kingambit), side(gholdengo, { tera: true }), { ...FIELD, crit: true })[0];
    expect(tera.desc).toContain('Tera Fighting Gholdengo on a critical hit');
  });

  it('turns a broken move into an error row', () => {
    const rows = calcMoves(lib, 9, side({ ...kingambit, moves: ['Not A Move'] }), side(gholdengo), FIELD);
    expect(rows[0].kind).not.toBe('damage');
  });
});

describe('presets and known species', () => {
  it('replaces evs and nature, or keeps the typical build', () => {
    expect(applyPreset(kingambit, 'set')).toBe(kingambit);
    expect(applyPreset(kingambit, 'physical')).toMatchObject({ nature: null, evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 0, spe: 0 } });
  });

  it('knows real species only', () => {
    expect(calcKnows(lib, 9, 'Urshifu-Rapid-Strike')).toBe(true);
    expect(calcKnows(lib, 9, 'Nonsense')).toBe(false);
  });
});
