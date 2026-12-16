import { TypeChart } from './analysis';
import { Boss } from './bosses';
import { balanceCheck, catchSuggestions, gapLines, gymCoverage, joinNames, RunMember } from './run-helper';

// just enough of the chart: water beats fire and rock, grass beats water and rock, fire beats grass
const chart: TypeChart = {
  fire: { fire: 0.5, water: 0.5, grass: 2, rock: 0.5 },
  water: { fire: 2, water: 0.5, grass: 0.5, rock: 2 },
  grass: { fire: 0.5, water: 2, grass: 0.5, rock: 2 },
  rock: { fire: 2, water: 1, grass: 1, rock: 1 },
};
const boss = (id: string, types: string[], aceLevel: number): Boss => ({ id, name: id[0].toUpperCase() + id.slice(1), kind: 'gym', types, aceLevel, badge: 'B' });
const bosses = [boss('roxanne', ['rock'], 15), boss('flannery', ['fire'], 29), boss('juan', ['water'], 46), { ...boss('wallace', ['water'], 58), kind: 'champion' as const }];
const torchic: RunMember = { name: 'Torchic', types: ['fire'], ability: null, attacks: [] };
const marshtomp: RunMember = { name: 'Marshtomp', types: ['water'], ability: null, attacks: [{ move: 'Water Gun', type: 'water', category: 'Special' }] };

describe('gymCoverage', () => {
  it('names who hits each gym hard, by move or by type, and flags gaps', () => {
    const rows = gymCoverage([torchic, marshtomp], bosses, chart, 3);
    expect(rows[0]).toEqual({ bossId: 'roxanne', status: 'ok', strong: ['Marshtomp (Water Gun)'], weak: ['Torchic'] });
    expect(rows[1].strong).toEqual(['Marshtomp (Water Gun)']);
    expect(rows[2]).toEqual({ bossId: 'juan', status: 'gap', strong: [], weak: ['Torchic'] });
    expect(gapLines(bosses, rows)).toEqual(['Nothing on your team is strong against Water (Juan and Wallace).']);
  });

  it('calls a gym risky when most of the team is weak to it, and skips mixed teams', () => {
    const rows = gymCoverage([torchic, { ...torchic, name: 'Vulpix' }, marshtomp], [boss('roxanne', ['rock'], 15), boss('cynthia', [], 62)], chart, 3);
    expect(rows.map((r) => r.status)).toEqual(['risky', 'mixed']);
  });
});

describe('catchSuggestions', () => {
  const pokemon = [
    { id: 270, speciesId: 270, name: 'Lotad', types: ['water', 'grass'] },
    { id: 273, speciesId: 273, name: 'Seedot', types: ['grass'] },
    { id: 252, speciesId: 252, name: 'Treecko', types: ['grass'] },
    { id: 129, speciesId: 129, name: 'Magikarp', types: ['water'] },
  ];
  const run = (encounters: { pokemon: number; area: string; minLevel: number }[], teamFamilies = new Set<string>()) =>
    catchSuggestions({
      bosses,
      coverage: gymCoverage([torchic, marshtomp], bosses, chart, 3),
      encounters: encounters.map((e) => ({ ...e, method: 'walk', maxLevel: e.minLevel, rate: 20 })),
      pokemonById: (id) => pokemon.find((p) => p.id === id) ?? null,
      family: (s) => `species-${s}`,
      teamFamilies,
      chart,
    });

  it('suggests the earliest catches that beat the gap gyms, with reasons', () => {
    const found = run([{ pokemon: 273, area: 'Route 102', minLevel: 3 }, { pokemon: 270, area: 'Route 102', minLevel: 4 }, { pokemon: 270, area: 'Route 114', minLevel: 15 },
      { pokemon: 129, area: 'Route 104', minLevel: 5 }]);
    expect(found.map((s) => s.pokemon.name)).toEqual(['Seedot', 'Lotad']);
    expect(found[1].why).toEqual(['Strong against Juan (Water) and Wallace (Water) with its Water/Grass type', 'Wild from Lv 4 at Route 102']);
  });

  it('skips swarms, slot 2 games, trades and the like', () => {
    const special = (conditions: string[], method = 'walk') => ({ pokemon: 273, area: 'Route 201', minLevel: 2, maxLevel: 2, rate: 10, method, conditions });
    const found = catchSuggestions({
      bosses, coverage: gymCoverage([torchic, marshtomp], bosses, chart, 3), chart, teamFamilies: new Set(),
      encounters: [special(['swarm-yes']), special(['slot2-firered']), special(['radar-on']), special([], 'npc-trade'), special(['time-day', 'radar-off'])],
      pokemonById: (id) => pokemon.find((p) => p.id === id) ?? null, family: (s) => `species-${s}`,
    });
    expect(found.length).toBe(1); // only the daytime walk without the radar counts
  });

  it('skips families already on the team and catches above the boss level', () => {
    expect(run([{ pokemon: 273, area: 'Route 102', minLevel: 3 }], new Set(['species-273']))).toEqual([]);
    expect(run([{ pokemon: 252, area: 'Safari Zone', minLevel: 60 }])).toEqual([]);
  });
});

describe('balanceCheck', () => {
  const physical = (name: string, types: string[]): RunMember => ({ name, types, ability: null, attacks: [{ move: 'Tackle', type: 'rock', category: 'Physical' }] });

  it('flags shared weaknesses, one-sided attacks and hms nobody learns', () => {
    const team = [physical('Torchic', ['fire']), physical('Slugma', ['fire']), physical('Geodude', ['rock'])];
    expect(balanceCheck(team, chart, 3, [{ move: 'Surf', label: 'HM03', learners: [] }, { move: 'Cut', label: 'HM01', learners: ['Torchic'] }])).toEqual([
      'Torchic, Slugma and Geodude are all weak to Water.',
      'Torchic and Slugma are both weak to Rock.',
      'Every attacking move on the team is Physical, so a Pokémon with high Defense walls all of them.',
      'Nobody on the team can learn Surf (HM03).',
    ]);
  });

  it('stays quiet for a balanced team and an empty one', () => {
    expect(balanceCheck([torchic, marshtomp], chart, 3, [])).toEqual([]);
    expect(balanceCheck([], chart, 3, [{ move: 'Surf', label: 'HM03', learners: [] }])).toEqual([]);
  });

  it('joins names in plain english', () => {
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
  });
});
