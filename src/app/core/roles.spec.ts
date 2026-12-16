import { DOUBLES_ROLES, roleChecklist, SINGLES_ROLES } from './roles';

const tusk = { name: 'Great Tusk', moves: ['Headlong Rush', 'Rapid Spin', 'Ice Spinner', 'Stealth Rock'], ability: 'Protosynthesis', item: 'Heavy-Duty Boots' };
const gambit = { name: 'Kingambit', moves: ['Sucker Punch', 'Swords Dance', 'Iron Head', 'Kowtow Cleave'], ability: 'Supreme Overlord', item: 'Leftovers' };
const blissey = { name: 'Blissey', moves: ['Seismic Toss', 'Soft-Boiled'], ability: 'Natural Cure', item: 'Heavy-Duty Boots' };

describe('roleChecklist', () => {
  it('names who covers each singles role and why', () => {
    const roles = roleChecklist([tusk, gambit, blissey], SINGLES_ROLES, new Set(['suckerpunch']));
    const by = (role: string) => roles.find((r) => r.role === role)?.by;
    expect(by('Hazard setter')).toEqual([{ name: 'Great Tusk', reason: 'Stealth Rock' }]);
    expect(by('Hazard removal')).toEqual([{ name: 'Great Tusk', reason: 'Rapid Spin' }]);
    expect(by('Speed control')).toEqual([{ name: 'Kingambit', reason: 'Sucker Punch' }]);
    expect(by('Status absorber or cleric')).toEqual([{ name: 'Blissey', reason: 'Natural Cure' }]);
    expect(by('Setup sweeper')).toEqual([{ name: 'Kingambit', reason: 'Swords Dance' }]);
    expect(by('Pivot')).toEqual([]); // missing
  });

  it('uses the doubles list for doubles', () => {
    const incin = { name: 'Incineroar', moves: ['Fake Out', 'Flare Blitz', 'Knock Off', 'Parting Shot'], ability: 'Intimidate', item: 'Safety Goggles' };
    const roles = roleChecklist([incin], DOUBLES_ROLES);
    expect(roles.map((r) => [r.role, r.by.length])).toEqual([['Fake Out', 1], ['Protect', 0], ['Redirection', 0], ['Speed control', 0]]);
  });
});
