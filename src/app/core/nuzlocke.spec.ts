import { Boss } from './bosses';
import { makeCatch } from '../data/test-runs';
import { newMember } from './members';
import { RunEncounter } from './models';
import { catchFromMember, caughtAs, checkEncounter, currentForm, evolveCatch, evolvedAbility, fallenText, starterSpecies, upcomingFinds, DEFAULT_RULES, EncounterCheck, joinParty, leaveParty, levelCap, newRun, nextBoss, partyBlock, runAreas } from './nuzlocke';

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

describe('runAreas', () => {
  const row = (area: string, minLevel: number, method = 'walk', maxLevel = minLevel + 1) => ({ pokemon: 1, area, method, minLevel, maxLevel, rate: 10 });

  it('groups floors of one place and orders areas by lowest land level', () => {
    const areas = runAreas([row('Granite Cave (B1F)', 9), row('Route 102', 3), row('Granite Cave (1F)', 6), row('Route 101', 2), row('', 1)]);
    expect(areas.map((a) => [a.name, a.minLevel, a.rows.length])).toEqual([['Route 101', 2, 1], ['Route 102', 3, 1], ['Granite Cave', 6, 2]]);
  });

  it('gives the starter pick its own area at the top, leaving the place its wild pokemon', () => {
    const gift = (area: string, pokemon: number) => ({ pokemon, area, method: 'gift', minLevel: 5, maxLevel: 5, rate: 100 });
    const areas = runAreas([row('Route 101', 2), gift('Route 101', 252), gift('Route 101', 255), gift('Route 101', 258), gift('Littleroot Town', 152)], [252, 255, 258]);
    expect(areas.map((a) => [a.name, a.rows.length])).toEqual([['Starter', 3], ['Route 101', 1], ['Littleroot Town', 1]]);
  });

  it('keeps story order for data that has it, with its starter pick still on top', () => {
    const listed = (area: string, pokemon: number, order: number, method = 'listed') => ({ pokemon, area, method, minLevel: 0, maxLevel: 0, rate: 0, order });
    const areas = runAreas([
      listed('Starter', 393, 0, 'gift'), listed('Starter', 390, 0, 'gift'), listed('Starter', 387, 0, 'gift'),
      listed('Route 203', 396, 5), listed('Lake Verity', 54, 3), listed('Route 201', 399, 2),
    ], [387, 390, 393]);
    expect(areas.map((a) => a.name)).toEqual(['Starter', 'Route 201', 'Lake Verity', 'Route 203']);
  });

  it('has no starter area when the starters are given in different places', () => {
    const gift = (area: string, pokemon: number) => ({ pokemon, area, method: 'gift', minLevel: 10, maxLevel: 10, rate: 100 });
    const areas = runAreas([gift('Cerulean City', 1), gift('Route 24', 4), gift('Vermilion City', 7)], [1, 4, 7]);
    expect(areas.some((a) => a.name === 'Starter')).toBe(false);
  });

  it('puts water-only areas by their highest level and gift or trade places last', () => {
    const areas = runAreas([
      row('Fortree City', 5, 'npc-trade', 100), row('Dewford Town', 5, 'old-rod', 10), row('Dewford Town', 5, 'surf', 35),
      row('Route 110', 12), row('Route 104', 4, 'walk'), row('Route 104', 5, 'old-rod'),
      row('Snowpoint Temple', 47), row('Snowpoint Temple', 1, 'static', 1), row('Mirage Island', 5, 'walk', 50),
    ]);
    expect(areas.map((a) => a.name)).toEqual(['Route 104', 'Route 110', 'Mirage Island', 'Dewford Town', 'Snowpoint Temple', 'Fortree City']);
    expect(areas[2].minLevel).toBe(5); // the shown level is still the lowest
  });
});

describe('joinParty and leaveParty', () => {
  const { team } = newRun({ id: 'r', teamId: 't', name: 'Run', game: 'emerald', rules: DEFAULT_RULES, now: 1 });
  const mud = makeCatch('m', 'r', { species: 'Mudkip', nickname: 'Mud', level: 7 });

  it('puts a boxed catch in the first free slot with a fresh set', () => {
    const joined = joinParty(mud, [mud], team);
    if (typeof joined === 'string') throw new Error(joined);
    expect(joined.pokemon).toMatchObject({ status: 'party', partySlot: 0, set: null });
    expect(joined.team.members).toEqual([expect.objectContaining({ slot: 0, species: 'Mudkip', nickname: 'Mud', level: 7, moves: [] })]);
  });

  it('uses the slot asked for when it is free', () => {
    const joined = joinParty(mud, [mud], team, 3) as Exclude<ReturnType<typeof joinParty>, string>;
    expect(joined.pokemon.partySlot).toBe(3);
    const taken = joinParty(mud, [mud], joined.team, 3) as Exclude<ReturnType<typeof joinParty>, string>;
    expect(taken.pokemon.partySlot).toBe(0); // slot 3 is used, so the first free one
  });

  it('keeps the party set when boxed, and brings it back', () => {
    const joined = joinParty(mud, [mud], team) as Exclude<ReturnType<typeof joinParty>, string>;
    const trained = { ...joined.team, members: [{ ...joined.team.members[0], level: 16, moves: ['Water Gun'] }] };
    const boxed = leaveParty(joined.pokemon, trained, { status: 'box' });
    expect(boxed.team.members).toEqual([]);
    expect(boxed.pokemon).toMatchObject({ status: 'box', partySlot: null, level: 16 });
    const back = joinParty(boxed.pokemon, [boxed.pokemon], boxed.team) as Exclude<ReturnType<typeof joinParty>, string>;
    expect(back.team.members[0]).toMatchObject({ level: 16, moves: ['Water Gun'] });
  });

  it('records where and to what a pokemon died, and keeps it out of the party', () => {
    const joined = joinParty(mud, [mud], team) as Exclude<ReturnType<typeof joinParty>, string>;
    const dead = leaveParty(joined.pokemon, joined.team, { status: 'dead', diedAt: ' Route 104 ', diedTo: 'Wingull' });
    expect(dead.pokemon).toMatchObject({ status: 'dead', diedAt: 'Route 104', diedTo: 'Wingull' });
    expect(joinParty(dead.pokemon, [dead.pokemon], dead.team)).toContain('fainted');
  });

  it('skips a slot still held by a party catch whose member was removed', () => {
    const holder = makeCatch('h', 'r', { status: 'party', partySlot: 0 });
    const joined = joinParty(mud, [holder, mud], team) as Exclude<ReturnType<typeof joinParty>, string>;
    expect(joined.pokemon.partySlot).toBe(1);
  });

  it("won't join a party team that already has six members", () => {
    const full = { ...team, members: [0, 1, 2, 3, 4, 5].map((slot) => newMember(slot, 'Zigzagoon', null, 'nuzlocke')) };
    expect(joinParty(mud, [mud], full)).toContain('full');
  });
});

describe('catchFromMember', () => {
  it('turns a hand-added party member into a party catch that can then be boxed with its set', () => {
    const { team } = newRun({ id: 'r', teamId: 't', name: 'Run', game: 'brilliant-diamond', rules: DEFAULT_RULES, now: 1 });
    const member = { ...newMember(2, 'Sprigatito', null, 'nuzlocke'), nickname: 'Sprig', moves: ['Leafage'] };
    const party = { ...team, members: [member] };
    const caught = catchFromMember(member, 'r', 'c1', 5);
    expect(caught).toMatchObject({ species: 'Sprigatito', nickname: 'Sprig', status: 'party', partySlot: 2, area: 'Added by hand' });
    const boxed = leaveParty(caught, party, { status: 'box' });
    expect(boxed.team.members).toEqual([]);
    expect(boxed.pokemon.set?.moves).toEqual(['Leafage']);
  });
});

describe('fallenText', () => {
  it('lists only the dead, with where and to what they fell when known', () => {
    const text = fallenText([
      makeCatch('a', 'r', { nickname: 'Rex', species: 'Poochyena', level: 12, status: 'dead', diedAt: 'Rustboro Gym', diedTo: 'Nosepass' }),
      makeCatch('b', 'r', { nickname: null, species: 'Wurmple', level: null, status: 'dead' }),
      makeCatch('c', 'r', { status: 'box' }),
    ]);
    expect(text).toBe('Fallen\n- Rex (Poochyena), Lv 12, fell at Rustboro Gym to Nosepass\n- Wurmple\n');
  });

  it('is empty when nobody has fallen', () => {
    expect(fallenText([makeCatch('c', 'r')])).toBe('');
  });
});

describe('starterSpecies', () => {
  it('takes #1, #4 and #7 of the regional dex', () => {
    expect(starterSpecies([252, 253, 254, 255, 256, 257, 258, 259])).toEqual([252, 255, 258]);
  });

  it('skips the victini that opens the black 2/white 2 dex', () => {
    expect(starterSpecies([494, 495, 496, 497, 498, 499, 500, 501])).toEqual([495, 498, 501]);
  });
});

describe('upcomingFinds', () => {
  const r = (area: string, pokemon: number) => ({ pokemon, area, method: 'walk', minLevel: 3, maxLevel: 4, rate: 20 });
  const areas = runAreas([r('Route 101', 1), r('Route 101', 2), r('Route 102', 2), r('Route 102', 3), r('Route 103', 4), r('Route 104', 5)]);
  const names: Record<number, string> = { 1: 'Zigzagoon', 2: 'Wurmple', 3: 'Lotad', 4: 'Wingull', 5: 'Taillow' };
  const families: Record<string, string> = { Zigzagoon: 'zig', Wurmple: 'wurm', Lotad: 'lotad', Wingull: 'gull', Taillow: 'tail', Linoone: 'zig' };

  it('lists each species once from the next areas not used yet, skipping families already caught', () => {
    const encounters: RunEncounter[] = [
      { runId: 'r', area: 'Route 101', species: 'Zigzagoon', outcome: 'caught', runPokemonId: 'z' },
      { runId: 'r', area: 'Route 102', species: 'Wurmple', outcome: 'dupe', runPokemonId: null }, // a dupe keeps the area open
    ];
    const finds = upcomingFinds(areas, encounters, new Set(['zig']), (id) => names[id], (s) => families[s], 2);
    expect(finds).toEqual([{ area: 'Route 102', species: 'Wurmple' }, { area: 'Route 102', species: 'Lotad' }, { area: 'Route 103', species: 'Wingull' }]);
  });

  it('only counts plain walking encounters', () => {
    const rows = [
      { ...r('Route 104', 4), method: 'old-rod' },
      { ...r('Route 104', 5), conditions: ['swarm-yes'] },
      { ...r('Route 104', 3), conditions: ['time-day'] },
    ];
    const finds = upcomingFinds(runAreas(rows), [], new Set(), (id) => names[id], (s) => families[s], 1);
    expect(finds).toEqual([{ area: 'Route 104', species: 'Lotad' }]);
  });
});

describe('evolving', () => {
  const { team } = newRun({ id: 'r', teamId: 't', name: 'Run', game: 'emerald', rules: DEFAULT_RULES, now: 1 });
  const duo = makeCatch('d', 'r', { species: 'Doduo', level: 2 });
  const joined = joinParty(duo, [duo], team) as Exclude<ReturnType<typeof joinParty>, string>;
  const withMoves = { ...joined.team, members: [{ ...joined.team.members[0], moves: ['Peck', 'Growl'], ability: 'Run Away' }] };

  it('shows a party catch as its member on the team', () => {
    const evolved = { ...withMoves, members: [{ ...withMoves.members[0], species: 'Dodrio', level: 31, nickname: 'Zoom' }] };
    expect(currentForm(joined.pokemon, evolved)).toMatchObject({ species: 'Dodrio', level: 31, nickname: 'Zoom' });
    expect(currentForm(duo, evolved)).toBe(duo); // boxed: its own record
  });

  it('keeps an evolution made in the editor through the box and back', () => {
    const evolved = { ...withMoves, members: [{ ...withMoves.members[0], species: 'Dodrio' }] };
    const boxed = leaveParty(joined.pokemon, evolved, { status: 'box' });
    expect(boxed.pokemon.species).toBe('Dodrio');
    const back = joinParty(boxed.pokemon, [boxed.pokemon], boxed.team) as Exclude<ReturnType<typeof joinParty>, string>;
    expect(back.team.members[0]).toMatchObject({ species: 'Dodrio', moves: ['Peck', 'Growl'] });
  });

  it('evolves a party member on the team, keeping its moves', () => {
    const result = evolveCatch(joined.pokemon, withMoves, 'Dodrio', () => 'Run Away');
    expect(result.team.members[0]).toMatchObject({ species: 'Dodrio', moves: ['Peck', 'Growl'], ability: 'Run Away' });
    expect(result.pokemon.species).toBe('Dodrio');
  });

  it('evolves a boxed catch and the set it keeps', () => {
    const boxed = leaveParty(joined.pokemon, withMoves, { status: 'box' });
    const result = evolveCatch(boxed.pokemon, boxed.team, 'Dodrio', (a) => a);
    expect(result.pokemon).toMatchObject({ species: 'Dodrio', set: expect.objectContaining({ species: 'Dodrio', moves: ['Peck', 'Growl'] }) });
    expect(result.team).toBe(boxed.team);
  });

  it('keeps the ability slot', () => {
    expect(evolvedAbility('Run Away', ['Run Away', 'Early Bird'], ['Run Away', 'Early Bird'])).toBe('Run Away');
    expect(evolvedAbility('Torrent', ['Torrent', 'Damp'], ['Blaze', 'Flash Fire'])).toBe('Blaze');
    expect(evolvedAbility('Damp', ['Torrent', 'Damp'], ['Blaze'])).toBe('Blaze');
    expect(evolvedAbility(null, [], [])).toBeNull();
  });

  it('remembers what was first caught', () => {
    const enc: RunEncounter[] = [{ runId: 'r', area: 'Route 201', species: 'Doduo', outcome: 'caught', runPokemonId: 'd' }];
    expect(caughtAs({ ...duo, species: 'Dodrio' }, enc)).toBe('Doduo');
    expect(caughtAs(duo, enc)).toBeNull();
  });
});
