import { formatCutoffs, importSql, latestMonth, parseChaos, pickCutoff, sqlText } from './usage';

// a cut-down chaos file in smogon's real shape
export const CHAOS = {
  info: { metagame: 'gen9ou', cutoff: 1695, 'cutoff deviation': 0, 'team type': null, 'number of battles': 1000 },
  data: {
    'Great Tusk': {
      'Raw count': 600, 'Viability Ceiling': [50, 91, 81, 64], usage: 0.3,
      Abilities: { protosynthesis: 200 },
      Items: { heavydutyboots: 100, boosterenergy: 60, nothing: 40 },
      Spreads: { 'Jolly:252/0/4/0/0/252': 150, 'Impish:252/0/252/0/4/0': 50 },
      Moves: { headlongrush: 190, rapidspin: 180, '': 30, icespinner: 160 },
      'Tera Types': { ground: 120, steel: 80 },
      Happiness: { 255: 200 },
      Teammates: { Gholdengo: 80, "Farfetch’d": 4 },
      'Checks and Counters': { Corviknight: { n: 100, p: 0.6, d: 0.05 }, Rare: { n: 5, p: 0.9, d: 0.1 } },
    },
    Gholdengo: {
      'Raw count': 500, 'Viability Ceiling': [40, 88, 80, 60], usage: 0.25,
      Abilities: { goodasgold: 100 }, Items: {}, Spreads: {}, Moves: { makeitrain: 100 }, 'Tera Types': {}, Teammates: {}, 'Checks and Counters': {},
    },
  },
};

describe('usage stats', () => {
  it('reads a chaos file into percentages, trimmed and sorted', () => {
    const imp = parseChaos(CHAOS, '2026-11');
    expect(imp.source).toEqual({ format: 'gen9ou', month: '2026-11', cutoff: 1695, battles: 1000 });
    const tusk = imp.pokemon[0];
    expect(tusk.species).toBe('Great Tusk');
    expect(tusk.usagePct).toBe(30);
    expect(tusk.viability).toBe(91);
    expect(tusk.moves.map((m) => m.value)).toEqual(['headlongrush', 'rapidspin', 'icespinner']); // empty slot dropped
    expect(tusk.moves[0].pct).toBe(95);
    expect(tusk.items).toEqual([{ value: 'heavydutyboots', pct: 50 }, { value: 'boosterenergy', pct: 30 }]); // "nothing" dropped
    expect(tusk.teammates[0]).toEqual({ species: 'Gholdengo', pct: 40, lift: 15 }); // 40% of tusk teams vs 25% usage
    expect(tusk.counters).toEqual([{ species: 'Corviknight', score: 40, pct: 60, dev: 5, matchups: 100 }]); // tiny samples dropped
  });

  it('refuses anything that is not a chaos file', () => {
    expect(() => parseChaos({ hello: 1 }, '2026-11')).toThrow();
    expect(() => parseChaos(null, '2026-11')).toThrow();
  });

  it('finds the newest month and the cutoff to use', () => {
    expect(latestMonth('<a href="2026-09/">x</a><a href="2026-11/">x</a><a href="2026-10/">x</a><a href="chaos/">')).toBe('2026-11');
    expect(latestMonth('nothing')).toBeNull();
    const listing = '<a href="gen9ou-0.json"><a href="gen9ou-1825.json"><a href="gen9ou-1500.json"><a href="gen9ou-1695.json"><a href="gen9oumonotype-0.json"><a href="gen9uu-1630.json">';
    expect(formatCutoffs(listing, 'gen9ou')).toEqual([0, 1500, 1695, 1825]);
    expect(pickCutoff(formatCutoffs(listing, 'gen9ou'))).toBe(1695);
    expect(pickCutoff([0, 1500, 1630, 1760])).toBe(1630);
    expect(pickCutoff([0])).toBe(0);
    expect(pickCutoff([])).toBeNull();
  });

  it('escapes text in the import sql', () => {
    expect(sqlText("Farfetch'd")).toBe("'Farfetch''d'");
    const sql = importSql(parseChaos(CHAOS, '2026-11'));
    expect(sql.startsWith('BEGIN IMMEDIATE;')).toBe(true);
    expect(sql.trim().endsWith('COMMIT;')).toBe(true);
  });
});
