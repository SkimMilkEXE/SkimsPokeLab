import { Dex } from '@pkmn/sim';
import { chartFromShowdown } from './analysis';
import { completeTeam, patchGaps, sharedWeaknesses, suggestSwaps, suggestTeammates, SuggestMember } from './suggest';
import { PokemonUsage } from './usage';

const chart = chartFromShowdown(Dex.forGen(9).types.all().filter((t) => !t.isNonstandard));
const TYPES: Record<string, string[]> = {
  'Great Tusk': ['ground', 'fighting'], Kingambit: ['dark', 'steel'], Gholdengo: ['steel', 'ghost'],
  Corviknight: ['flying', 'steel'], Dragapult: ['dragon', 'ghost'], Rotom: ['electric', 'ghost'], Rare: ['normal'],
};
const typesOf = (s: string) => TYPES[s] ?? null;

const usage = (species: string, usagePct: number, extra: Partial<PokemonUsage> = {}): PokemonUsage => ({
  species, usagePct, rawCount: 5000, viability: 80, moves: [], items: [], abilities: [], spreads: [], tera: [], teammates: [], counters: [], ...extra,
});
const POKEMON = [
  usage('Great Tusk', 30, { teammates: [{ species: 'Corviknight', pct: 20, lift: 6 }] }),
  usage('Dragapult', 20, { counters: [{ species: 'Kingambit', score: 60, pct: 70, dev: 2, matchups: 100 }] }),
  usage('Corviknight', 15, { moves: [{ value: 'uturn', pct: 80 }, { value: 'defog', pct: 60 }], counters: [] }),
  usage('Gholdengo', 25, { counters: [{ species: 'Corviknight', score: 50, pct: 60, dev: 2, matchups: 100 }] }),
  usage('Rotom', 5, { abilities: [{ value: 'levitate', pct: 100 }] }),
  usage('Rare', 4, { rawCount: 10 }),
  usage('Niche', 0.5, { teammates: [{ species: 'Great Tusk', pct: 90, lift: 60 }] }), // big lift from a few players
];
const member = (species: string, moves: string[] = []): SuggestMember => ({ name: species, species, types: TYPES[species], ability: null, item: null, moves });
const team = [member('Great Tusk', ['Stealth Rock', 'Rapid Spin']), member('Kingambit', ['Swords Dance'])];

describe('suggestTeammates', () => {
  const results = suggestTeammates({ team, pokemon: POKEMON, typesOf, chart, gen: 9, doubles: false, moveName: (id) => ({ uturn: 'U-turn', defog: 'Defog' })[id] ?? id });
  const corv = results.find((r) => r.species === 'Corviknight');

  it('leaves out team members and small samples, best first', () => {
    expect(results.map((r) => r.species)).not.toContain('Great Tusk');
    expect(results.map((r) => r.species)).not.toContain('Rare');
    expect(results.map((r) => r.species)).not.toContain('Niche');
    expect(results[0].species).toBe('Corviknight');
  });

  it('gives each part its reasons with real numbers', () => {
    expect(corv?.why).toContain('Often paired with Great Tusk (+6)');
    expect(corv?.why).toContain('Checks Gholdengo, which nobody on your team does'); // dragapult is checked by kingambit already
    expect(corv?.why).toContain('Fills Pivot (U-turn on 80% of sets)');
    expect(corv?.why).toContain('On 15% of teams');
    expect(corv?.parts).toEqual({ synergy: 0.6, threats: 0.5, roles: 1, types: 0, usage: 0.75 }); // tusk and gambit share no weakness
    expect(corv?.score).toBe(2.85);
  });

  it('rewards resisting a shared weakness and marks adding to one', () => {
    const steel = [member('Kingambit'), member('Gholdengo')]; // both weak to fire and ground
    const corvs = suggestTeammates({ team: steel, pokemon: POKEMON, typesOf, chart, gen: 9, doubles: false }).find((r) => r.species === 'Corviknight');
    expect(corvs?.why).toContain('Resists Ground, a shared weakness');
    expect(corvs?.why).toContain('Also weak to Fire, a shared weakness already');
    expect(corvs?.parts.types).toBe(0);
    const heat = (s: string) => (s === 'Rotom' ? ['electric', 'fire'] : typesOf(s)); // as rotom-heat
    const rotom = suggestTeammates({ team: steel, pokemon: POKEMON, typesOf: heat, chart, gen: 9, doubles: false }).find((r) => r.species === 'Rotom');
    expect(rotom?.why).toContain('Resists Fire and Ground, shared weaknesses'); // fire by its typing, ground by levitate
  });
});

describe('threats a suggestion checks', () => {
  it('skips its own mirror and shortens long lists', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F'];
    const pool = [
      usage('Corviknight', 30, { counters: [{ species: 'Corviknight', score: 50, pct: 60, dev: 2, matchups: 100 }] }),
      ...names.map((n) => usage(n, 20, { counters: [{ species: 'Corviknight', score: 50, pct: 60, dev: 2, matchups: 100 }] })),
    ];
    const corv = suggestTeammates({ team: [member('Great Tusk')], pokemon: pool, typesOf: (s) => TYPES[s] ?? ['normal'], chart, gen: 9, doubles: false })
      .find((r) => r.species === 'Corviknight');
    expect(corv?.why).toContain('Checks A, B, C, D and 2 more, which nobody on your team does');
    expect(corv?.parts.threats).toBe(3); // six threats, not seven
  });
});

describe('shared weaknesses and patch the gaps', () => {
  it('finds types two or more members are weak to', () => {
    expect(sharedWeaknesses(team, chart, 9)).toEqual([]);
    expect(sharedWeaknesses([member('Kingambit'), member('Gholdengo')], chart, 9)).toEqual(['fire', 'ground']);
  });

  it('lists the most used pokemon that resist a gap, counting abilities', () => {
    const gaps = patchGaps(['ground', 'fighting'], POKEMON, typesOf, chart, 9, ['Great Tusk']);
    expect(gaps.get('ground')?.map((p) => [p.species, p.multiplier])).toEqual([['Corviknight', 0], ['Rotom', 0]]); // rotom by levitate
    expect(gaps.get('fighting')?.map((p) => p.species)).toEqual(['Dragapult', 'Gholdengo', 'Rotom']); // corviknight is neutral
  });
});

describe('completeTeam', () => {
  it('fills the open slots one pick at a time, rescoring after each', () => {
    const picks = completeTeam({ team, pokemon: POKEMON, typesOf, chart, gen: 9, doubles: false }, 2);
    expect(picks.map((p) => p.species)).toEqual(['Corviknight', 'Dragapult']);
    // corviknight makes fire a shared weakness (with kingambit), so dragapult's fire resist beats gholdengo's usage
    expect(picks[1].why).toContain('Resists Fire, a shared weakness');
  });

  it('stops when nothing is left to suggest', () => {
    expect(completeTeam({ team, pokemon: POKEMON, typesOf, chart, gen: 9, doubles: false }, 6).length).toBe(4);
  });
});

describe('suggestSwaps', () => {
  const input = (members: SuggestMember[]) => ({ team: members, pokemon: POKEMON, typesOf, chart, gen: 9, doubles: false });

  it('swaps a weak member for a clearly better pick, with the trade-offs', () => {
    const swaps = suggestSwaps(input([member('Great Tusk', ['Stealth Rock', 'Rapid Spin']), member('Rotom')]));
    const rotom = swaps.find((s) => s.out.species === 'Rotom');
    expect(rotom?.replacement.species).toBe('Corviknight');
    expect(rotom?.index).toBe(1);
    expect(rotom?.gain).toBeGreaterThanOrEqual(0.5);
    expect(rotom?.gain).toBeCloseTo((rotom?.replacement.score ?? 0) - (rotom?.keepScore ?? 0), 1);
    expect(rotom?.rolesGained).toContain('Pivot'); // corviknight's common u-turn
    expect(rotom?.rolesLost).toEqual([]);
  });

  it('skips members it has no stats to compare, and ranks by gain', () => {
    const swaps = suggestSwaps(input([member('Great Tusk'), { ...member('Rotom'), species: 'Missingno', name: 'Missingno' }]));
    expect(swaps.map((s) => s.out.species)).not.toContain('Missingno');
    expect(swaps.map((s) => s.gain)).toEqual([...swaps.map((s) => s.gain)].sort((a, b) => b - a));
  });

  it('offers each incoming pokemon once', () => {
    const species = suggestSwaps(input([member('Great Tusk'), member('Rotom'), member('Great Tusk')])).map((s) => s.replacement.species);
    expect(species).toEqual([...new Set(species)]);
  });
});
