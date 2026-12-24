// shared fixture for usage stats tests. kept out of spec files: importing one spec from another makes vitest
// lose that spec's tests when both run in the same worker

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
