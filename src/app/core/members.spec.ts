import { makeMember, makeTeam } from '../data/test-teams';
import { changeSpecies, formatEvs, newMember, removeMember, setMember } from './members';

describe('newMember', () => {
  it('uses level 100 for competitive and 50 for a playthrough', () => {
    expect(newMember(0, 'Pikachu', 'Static', 'competitive')).toMatchObject({ level: 100, ability: 'Static', moves: [] });
    expect(newMember(0, 'Pikachu', 'Static', 'normal').level).toBe(50);
  });

  it('starts with 0 evs and 31 ivs', () => {
    const m = newMember(0, 'Pikachu', null, 'competitive');
    expect(Object.values(m.evs).every((v) => v === 0)).toBe(true);
    expect(Object.values(m.ivs).every((v) => v === 31)).toBe(true);
  });
});

describe('team member edits', () => {
  it('replaces a slot in place and keeps slot order', () => {
    const team = setMember(makeTeam('t'), makeMember(1, 'Raichu'));
    expect(team.members.map((m) => m.species)).toEqual(['Pikachu', 'Raichu']);
    expect(setMember(makeTeam('t', { members: [makeMember(4)] }), makeMember(2)).members.map((m) => m.slot)).toEqual([2, 4]);
  });

  it('removes a slot', () => {
    expect(removeMember(makeTeam('t'), 0).members.map((m) => m.slot)).toEqual([1]);
  });

  it('changing species starts a fresh set, keeping slot and level', () => {
    const old = { ...makeMember(0), level: 42, nature: 'Adamant', evs: { hp: 0, atk: 252, def: 0, spa: 0, spd: 4, spe: 252 } };
    const changed = changeSpecies(old, 'Raichu', 'Lightning Rod');
    expect(changed).toMatchObject({ slot: 0, level: 42, species: 'Raichu', ability: 'Lightning Rod', item: null, nature: null, moves: [] });
    expect(Object.values(changed.evs).every((v) => v === 0)).toBe(true);
  });
});

describe('formatEvs', () => {
  it('writes evs like showdown, skipping zeros', () => {
    expect(formatEvs({ hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 })).toBe('4 HP / 252 SpA / 252 Spe');
    expect(formatEvs({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 })).toBe('');
  });
});
