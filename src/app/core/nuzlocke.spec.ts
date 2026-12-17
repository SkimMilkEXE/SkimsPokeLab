import { Boss } from './bosses';
import { makeCatch } from '../data/test-runs';
import { RunEncounter } from './models';
import { checkEncounter, DEFAULT_RULES, EncounterCheck, levelCap, newRun, nextBoss, partyBlock } from './nuzlocke';

const boss = (id: string, aceLevel: number): Boss => ({ id, name: id, kind: 'gym', types: ['rock'], aceLevel, badge: 'x' });
const bosses = [boss('roxanne', 15), boss('brawly', 19), boss('wattson', 24)];

describe('newRun', () => {
  it('makes an active run and an empty nuzlocke party team linked to it', () => {
    const { run, team } = newRun({ id: 'r1', teamId: 't1', name: '  Hardcore  ', game: 'emerald', rules: DEFAULT_RULES, now: 5 });
    expect(run).toEqual({ id: 'r1', name: 'Hardcore', game: 'emerald', rules: DEFAULT_RULES, status: 'active', createdAt: 5, updatedAt: 5 });
    expect(team).toMatchObject({ id: 't1', name: 'Hardcore', mode: 'nuzlocke', game: 'emerald', format: null, runId: 'r1', members: [] });
    expect(run.rules).not.toBe(DEFAULT_RULES); // a copy, so editing a run never changes the defaults
  });

  it('names a blank run', () => {
    expect(newRun({ id: 'r', teamId: 't', name: ' ', game: 'emerald', rules: DEFAULT_RULES, now: 1 }).run.name).toBe('Untitled run');
  });
});

describe('level caps', () => {
  it('uses the first boss not beaten yet, in story order', () => {
    expect(nextBoss(bosses, new Set())?.id).toBe('roxanne');
    expect(levelCap(bosses, new Set(['roxanne']))).toBe(19);
    expect(levelCap(bosses, new Set(['brawly']))).toBe(15); // beating one out of order doesn't skip roxanne
  });

  it('has no cap once every boss is beaten', () => {
    expect(nextBoss(bosses, new Set(bosses.map((b) => b.id)))).toBeNull();
    expect(levelCap(bosses, new Set(bosses.map((b) => b.id)))).toBeNull();
  });
});

describe('checkEncounter', () => {
  const families: Record<string, string> = { Poochyena: 'pooch', Mightyena: 'pooch', Zigzagoon: 'zig', Wurmple: 'wurm' };
  const base: EncounterCheck = {
    rules: DEFAULT_RULES, area: 'Route 101', species: 'Zigzagoon', shiny: false,
    encounters: [], caught: [], family: (s) => families[s],
  };
  const logged = (area: string, outcome: RunEncounter['outcome'], species: string | null = 'Wurmple'): RunEncounter =>
    ({ runId: 'r', area, species, outcome, runPokemonId: null });
  const pooch = makeCatch('p1', 'r', { species: 'Mightyena', nickname: 'Rex', status: 'dead' });

  it('counts the first encounter in an area', () => {
    expect(checkEncounter(base)).toEqual({ kind: 'open' });
  });

  it('only counts one encounter per area', () => {
    const v = checkEncounter({ ...base, encounters: [logged('Route 101', 'fled')] });
    expect(v.kind).toBe('used');
    expect(checkEncounter({ ...base, encounters: [logged('Route 102', 'caught')] }).kind).toBe('open');
  });

  it('dupes clause lets you retry a family you already caught, even if it died', () => {
    const v = checkEncounter({ ...base, species: 'Poochyena', caught: [pooch] });
    expect(v).toMatchObject({ kind: 'dupe' });
    expect(v.kind !== 'open' && v.reason).toContain('Rex (Mightyena)');
  });

  it('a dupe retry keeps the area open', () => {
    expect(checkEncounter({ ...base, encounters: [logged('Route 101', 'dupe', 'Poochyena')] }).kind).toBe('open');
  });

  it('without the dupes clause a repeat family is a normal encounter', () => {
    const rules = { ...DEFAULT_RULES, dupes: false };
    expect(checkEncounter({ ...base, rules, species: 'Poochyena', caught: [pooch] }).kind).toBe('open');
  });

  it('species clause blocks a repeat family when there is no dupes clause', () => {
    const rules = { ...DEFAULT_RULES, dupes: false, species: true };
    expect(checkEncounter({ ...base, rules, species: 'Poochyena', caught: [pooch] }).kind).toBe('blocked');
  });

  it('shiny clause allows a shiny even in a used area', () => {
    const used = [logged('Route 101', 'caught')];
    expect(checkEncounter({ ...base, shiny: true, encounters: used }).kind).toBe('shiny');
    expect(checkEncounter({ ...base, shiny: true, encounters: used, rules: { ...DEFAULT_RULES, shiny: false } }).kind).toBe('used');
  });
});

describe('partyBlock', () => {
  const party = (n: number) => Array.from({ length: n }, (_, i) => makeCatch(`m${i}`, 'r', { status: 'party', partySlot: i }));

  it('keeps dead and released pokemon out of the party', () => {
    expect(partyBlock(makeCatch('d', 'r', { status: 'dead', nickname: 'Mud' }), [])).toContain('fainted');
    expect(partyBlock(makeCatch('x', 'r', { status: 'released' }), [])).toContain('released');
  });

  it('lets a boxed pokemon join until the party has six', () => {
    const boxed = makeCatch('b', 'r');
    expect(partyBlock(boxed, party(5))).toBeNull();
    expect(partyBlock(boxed, party(6))).toContain('full');
  });
});
