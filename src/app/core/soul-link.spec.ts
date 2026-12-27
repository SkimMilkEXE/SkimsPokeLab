import { makeCatch, makeRun } from '../data/test-runs';
import { RunEncounter, RunPokemon, RunRules } from './models';
import { buildSnapshot, ShareSnapshot } from './share-code';
import { BossPrepResult, PrepPick } from './boss-prep';
import { newRoomCode, pairRuns, partnerUpdate, readRoomCode, RunPartner, soulLinkIssues, soulLinkPrep, SoulPair } from './soul-link';

const RULES: RunRules = { dupes: true, shiny: true, species: false, setMode: false, soulLink: true };
const caught = (area: string, p: RunPokemon | null, outcome: RunEncounter['outcome'] = 'caught'): RunEncounter =>
  ({ runId: 'me', area, species: p?.species ?? null, outcome, runPokemonId: p?.id ?? null });

// the partner's run as their code would carry it
function partner(catches: RunPokemon[], encounters: RunEncounter[]): ShareSnapshot {
  return buildSnapshot(makeRun('them'), catches, encounters, [], 'May', 2000);
}

const TYPES: Record<string, string> = { Mudkip: 'water', Treecko: 'grass', Wingull: 'water', Zigzagoon: 'normal', Poochyena: 'dark', Torchic: 'fire', Lotad: 'water' };
const primaryType = (s: string) => TYPES[s] ?? null;

describe('pairRuns', () => {
  it('pairs the same area and gives every state a reason', () => {
    const mud = makeCatch('m1', 'me', { species: 'Mudkip', nickname: null, area: 'Route 101', status: 'party', partySlot: 0 });
    const zig = makeCatch('m2', 'me', { species: 'Zigzagoon', nickname: null, area: 'Route 102' });
    const wing = makeCatch('m3', 'me', { species: 'Wingull', nickname: null, area: 'Route 104', status: 'dead', diedAt: 'Petalburg Woods' });
    const tree = makeCatch('t1', 'them', { species: 'Treecko', nickname: null, area: 'route 101', status: 'party', partySlot: 0 });
    const lotad = makeCatch('t3', 'them', { species: 'Lotad', nickname: null, area: 'Route 104' });
    const torchic = makeCatch('t5', 'them', { species: 'Torchic', nickname: null, area: 'Route 110' });
    const pairs = pairRuns(
      { pokemon: [mud, zig, wing], encounters: [caught('Route 101', mud), caught('Route 102', zig), caught('Route 103', null, 'fled'), caught('Route 104', wing)] },
      partner([tree, lotad, torchic], [caught('route 101', tree), caught('Route 103', null, 'skipped'), caught('Route 104', lotad), caught('Route 110', torchic)]),
      [], RULES,
    );
    expect(pairs.map((p) => `${p.area}:${p.state}`)).toEqual([
      'Route 101:alive', 'Route 102:waiting', 'Route 103:broken', 'Route 104:dead', 'Route 110:waiting',
    ]);
    expect(pairs[3].reason).toBe('Wingull fainted at Petalburg Woods, so Lotad is dead too.');
    expect(pairs[2].reason).toBe("You didn't catch anything in Route 103, so this pair can't be used.");
  });

  it('breaks a pair when only the partner failed, and uses manual links for differently named areas', () => {
    const mud = makeCatch('m1', 'me', { area: 'Route 101' });
    const zig = makeCatch('m2', 'me', { species: 'Zigzagoon', area: 'Mt. Pyre' });
    const tree = makeCatch('t2', 'them', { species: 'Poochyena', area: 'Mount Pyre' });
    const pairs = pairRuns(
      { pokemon: [mud, zig], encounters: [caught('Route 101', mud), caught('Mt. Pyre', zig)] },
      partner([tree], [caught('Route 101', null, 'failed'), caught('Mount Pyre', tree)]),
      [{ myArea: 'Mt. Pyre', partnerArea: 'Mount Pyre' }], RULES,
    );
    expect(pairs.map((p) => `${p.area}:${p.state}`)).toEqual(['Route 101:broken', 'Mt. Pyre:alive']);
    expect(pairs[0].reason).toContain('May didn');
  });

  it('only links starters when the run says so, and leaves extra catches unpaired', () => {
    const mud = makeCatch('m1', 'me', { area: 'Starter' });
    const shiny = makeCatch('m2', 'me', { species: 'Zigzagoon', area: 'Route 101', shiny: true });
    const tree = makeCatch('t1', 'them', { species: 'Treecko', area: 'Starter' });
    const mine = { pokemon: [mud, shiny], encounters: [caught('Starter', mud)] };
    const theirs = partner([tree], [caught('Starter', tree)]);
    expect(pairRuns(mine, theirs, [], RULES).map((p) => `${p.area}:${p.state}`)).toEqual(['Starter:unpaired', 'Route 101:unpaired']);
    expect(pairRuns(mine, theirs, [], { ...RULES, linkStarters: true })[0].state).toBe('alive');
  });
});

describe('soulLinkIssues', () => {
  const run = (mine: RunPokemon[], theirs: RunPokemon[], rules = RULES) => {
    const pairs = pairRuns(
      { pokemon: mine, encounters: mine.map((p) => caught(p.area, p)) },
      partner(theirs, theirs.map((p) => caught(p.area, p))), [], rules,
    );
    return soulLinkIssues(pairs, rules, primaryType).map((i) => `${i.kind}: ${i.text}`);
  };

  it('asks you to bury a pokemon whose partner died, and never for one already dead', () => {
    expect(run(
      [makeCatch('m1', 'me', { nickname: null, status: 'party', partySlot: 0 })],
      [makeCatch('t1', 'them', { species: 'Treecko', nickname: null, status: 'dead', diedAt: 'Route 104' })],
    )).toEqual(['bury: Mudkip must be buried: its partner Treecko fainted at Route 104.']);
    expect(run([makeCatch('m1', 'me', { status: 'dead' })], [makeCatch('t1', 'them', { status: 'dead' })])).toEqual([]);
  });

  it("keeps pairs boxed together and flags a broken pair's pokemon in the party", () => {
    expect(run(
      [makeCatch('m1', 'me', { nickname: null, status: 'party', partySlot: 0 })],
      [makeCatch('t1', 'them', { species: 'Treecko', nickname: null, status: 'box' })],
    )).toEqual(['box-together: Mudkip is in your party but its partner Treecko is boxed.']);
    const mud = makeCatch('m1', 'me', { nickname: null, status: 'party', partySlot: 0 });
    const pairs = pairRuns({ pokemon: [mud], encounters: [caught('Route 101', mud)] }, partner([], [caught('Route 101', null, 'fled')]), [], RULES);
    expect(soulLinkIssues(pairs, RULES, primaryType).map((i) => i.kind)).toEqual(['unusable']);
  });

  it('checks the type clause off, within your party, and across both parties', () => {
    const mine = [
      makeCatch('m1', 'me', { species: 'Mudkip', nickname: null, area: 'A', status: 'party', partySlot: 0 }),
      makeCatch('m2', 'me', { species: 'Wingull', nickname: null, area: 'B', status: 'party', partySlot: 1 }),
      makeCatch('m3', 'me', { species: 'Zigzagoon', nickname: null, area: 'C', status: 'party', partySlot: 2 }),
    ];
    const theirs = [
      makeCatch('t1', 'them', { species: 'Treecko', nickname: null, area: 'A', status: 'party', partySlot: 0 }),
      makeCatch('t2', 'them', { species: 'Torchic', nickname: null, area: 'B', status: 'party', partySlot: 1 }),
      makeCatch('t3', 'them', { species: 'Lotad', nickname: null, area: 'C', status: 'party', partySlot: 2 }),
    ];
    expect(run(mine, theirs, { ...RULES, typeClause: 'off' })).toEqual([]);
    expect(run(mine, theirs, { ...RULES, typeClause: 'party' })).toEqual(['type-clause: Type clause: Wingull and Mudkip are both water types.']);
    expect(run(mine, theirs, { ...RULES, typeClause: 'both' })).toEqual([
      'type-clause: Type clause: Mudkip and Lotad (partner) are both water types.',
      'type-clause: Type clause: Wingull and Lotad (partner) are both water types.',
    ]);
  });
});

describe('partnerUpdate', () => {
  it('tells your own code, a first partner, newer, older and a different partner apart', () => {
    const code = partner([], []); // run "them", sent at 2000
    const stored = (changedAt: number, partnerRunId = 'them'): RunPartner => ({ runId: 'me', partnerRunId, trainer: 'May', snapshot: code, changedAt, importedAt: 0 });
    expect(partnerUpdate(null, code, 'them')).toBe('own');
    expect(partnerUpdate(null, code, 'me')).toBe('new');
    expect(partnerUpdate(stored(1000), code, 'me')).toBe('newer');
    expect(partnerUpdate(stored(2000), code, 'me')).toBe('older');
    expect(partnerUpdate(stored(1000, 'someone-else'), code, 'me')).toBe('switch');
  });
});

describe('room codes', () => {
  it('makes codes that read back', () => {
    const code = newRoomCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(readRoomCode(code)).toBe(code);
  });

  it('cleans up typed codes', () => {
    expect(readRoomCode(' abcde-fgh23 ')).toBe('ABCDEFGH23');
  });

  it('refuses look-alikes and wrong lengths', () => {
    expect(readRoomCode('ABCDEFGH20')).toBeNull(); // 0 isn't used
    expect(readRoomCode('ABCDEFGH2')).toBeNull();
    expect(readRoomCode('')).toBeNull();
  });
});

describe('soulLinkPrep', () => {
  const pick = (id: string, type: string, score: number): PrepPick => ({ id, name: id, score, strengths: [], dangers: [], notes: [], types: [type] });
  const theirs = (species: string, status: 'party' | 'box') => ({ id: `t-${species}`, species, nickname: null, level: 10, area: 'A', status, partySlot: null, diedAt: null, diedTo: null, shiny: false });
  const pair = (mineId: string, species: string, status: 'party' | 'box'): SoulPair =>
    ({ area: mineId, partnerArea: mineId, mine: makeCatch(mineId, 'r', { species: mineId }), theirs: theirs(species, status), state: 'alive', reason: '' });
  const result = (...picks: PrepPick[]): BossPrepResult => ({ picks, others: [], movesKnown: 0 });
  const types: Record<string, string> = { Growlithe: 'fire', Mudkip: 'water', Zubat: 'poison' };
  const typeOf = (s: string) => types[s] ?? null;
  const soulLink = (typeClause: RunRules['typeClause']): RunRules => ({ dupes: true, shiny: true, species: false, setMode: false, soulLink: true, typeClause });

  it('says what the partner brings, and when it is boxed on their side', () => {
    const out = soulLinkPrep(result(pick('a', 'water', 5)), [pair('a', 'Growlithe', 'box')], soulLink('off'), 'May', typeOf);
    expect(out.picks[0].notes).toEqual(["Paired with May's Growlithe: they bring it too (it's in their box now)."]);
  });

  it('lets the next best through when a pick repeats a primary type in your party', () => {
    const out = soulLinkPrep(result(pick('a', 'water', 9), pick('b', 'water', 8), pick('c', 'fire', 7)), [], soulLink('party'), 'May', typeOf);
    expect(out.picks.map((p) => p.id)).toEqual(['a', 'c']);
    expect(out.others[0]).toMatchObject({ id: 'b', leftOut: 'type clause: a is Water too' });
  });

  it("counts the partner's half with the both-parties clause", () => {
    const out = soulLinkPrep(result(pick('a', 'water', 9), pick('b', 'fire', 8)), [pair('a', 'Growlithe', 'party')], soulLink('both'), 'May', typeOf);
    expect(out.picks.map((p) => p.id)).toEqual(['a']);
    expect(out.others[0].leftOut).toBe("type clause: May's Growlithe is Fire too");
  });

  it('changes nothing outside soul link', () => {
    const plain = result(pick('a', 'water', 9), pick('b', 'water', 8));
    expect(soulLinkPrep(plain, [], { dupes: true, shiny: true, species: false, setMode: false, typeClause: 'party' }, 'May', typeOf)).toBe(plain);
  });
});
