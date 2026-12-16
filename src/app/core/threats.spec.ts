import * as lib from '@smogon/calc';
import { newMember } from './members';
import { StatTable, TeamMember } from './models';
import { threatCheck, ThreatInput } from './threats';

const evs = (e: Partial<StatTable>): StatTable => ({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...e });
const set = (species: string, moves: string[], extra: Partial<TeamMember> = {}): TeamMember =>
  ({ ...newMember(0, species, null, 'competitive'), moves, ...extra });

const kingambit = set('Kingambit', ['Kowtow Cleave', 'Sucker Punch'], { nature: 'Adamant', ability: 'Supreme Overlord', evs: evs({ hp: 252, atk: 252 }) });
const blissey = set('Blissey', ['Seismic Toss', 'Soft-Boiled'], { nature: 'Bold', ability: 'Natural Cure', evs: evs({ hp: 252, def: 252 }) });
const threat = (member: TeamMember, counters: string[] = []): ThreatInput => ({ member, usagePct: 20, counters });

describe('threatCheck', () => {
  const dragapult = set('Dragapult', ['Shadow Ball', 'Draco Meteor'], { nature: 'Timid', ability: 'Infiltrator', evs: evs({ spa: 252, spe: 252 }) });
  const [result] = threatCheck(lib, 9, [kingambit], [threat(dragapult, ['Kingambit', 'Ting-Lu', 'Blissey'])], false);

  it('calcs both ways and finds the answer', () => {
    expect(result.matchups[0].dealt?.move).toBe('Kowtow Cleave');
    expect(result.answers).toEqual(['Kingambit']); // dark stab ohkos dragapult
    expect(result.smogonAnswers).toEqual(['Kingambit']);
    expect(result.isThreat).toBe(false);
    expect(result.reasons).toContain('None of yours outspeed it');
    expect(result.fixes).toEqual(['Ting-Lu', 'Blissey']); // kingambit is already on the team
  });

  it('marks a threat nobody switches into or 2HKOs, with numbers', () => {
    const greatTusk = set('Great Tusk', ['Headlong Rush', 'Close Combat'], { nature: 'Jolly', ability: 'Protosynthesis', evs: evs({ atk: 252, spe: 252 }) });
    const [tusk] = threatCheck(lib, 9, [kingambit], [threat(greatTusk, ['Corviknight'])], false);
    expect(tusk.isThreat).toBe(true);
    expect(tusk.switchIns).toEqual([]);
    expect(tusk.reasons[0]).toMatch(/^1 of your 1 take over 50% from it \(worst: (Headlong Rush|Close Combat) does /);
    expect(tusk.reasons).toContain('Nobody on your team is sure to 2HKO it');
  });

  it('counts a bulky member as a safe switch-in and sorts threats first', () => {
    const results = threatCheck(lib, 9, [blissey], [
      threat(set('Gholdengo', ['Shadow Ball', 'Make It Rain'], { nature: 'Modest', evs: evs({ spa: 252 }) }), ['Blissey']),
      threat(set('Great Tusk', ['Close Combat'], { nature: 'Adamant', evs: evs({ atk: 252 }) }), ['Corviknight']),
    ], false);
    expect(results.map((r) => [r.species, r.isThreat])).toEqual([['Great Tusk', true], ['Gholdengo', false]]);
    expect(results[1].switchIns).toEqual(['Blissey']);
  });

  it("doesn't let an empty smogon list overrule a safe switch-in that also 2HKOs", () => {
    const corv = set('Corviknight', ['Brave Bird'], { nature: 'Adamant', evs: evs({ hp: 252, atk: 252 }) });
    const [result] = threatCheck(lib, 9, [corv], [threat(set('Cinderace', ['Court Change']), ['Dondozo'])], false);
    expect(result.reasons).toContain("None of your team is in Smogon's checks and counters for it");
    expect(result.switchIns).toEqual(['Corviknight']); // court change does no damage
    expect(result.answers).toEqual(['Corviknight']);
    expect(result.isThreat).toBe(false);
  });

  it('skips pokemon already on the team', () => {
    expect(threatCheck(lib, 9, [kingambit], [threat(kingambit)], false)).toEqual([]);
  });
});
