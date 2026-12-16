import { makeMember, makeTeam } from '../data/test-teams';
import { createTeam, dlcVersions, duplicateTeam, filterTeams, GameVersion, groupTeams, playthroughGames, teamGeneration } from './team-list';

const gameName = (key: string) => ({ emerald: 'Emerald', platinum: 'Platinum' })[key] ?? key;

describe('filterTeams', () => {
  const teams = [
    makeTeam('a', { name: 'Rain Team', folderId: 'f1' }),
    makeTeam('b', { name: 'Sun', members: [{ ...makeMember(0, 'Torkoal'), nickname: 'Smokey' }] }),
  ];

  it('matches team name, species and nickname, ignoring case', () => {
    expect(filterTeams(teams, 'rain', null).map((t) => t.id)).toEqual(['a']);
    expect(filterTeams(teams, 'TORKOAL', null).map((t) => t.id)).toEqual(['b']);
    expect(filterTeams(teams, 'smok', null).map((t) => t.id)).toEqual(['b']);
    expect(filterTeams(teams, '  ', null).length).toBe(2);
  });

  it('limits to one folder', () => {
    expect(filterTeams(teams, '', 'f1').map((t) => t.id)).toEqual(['a']);
  });
});

describe('groupTeams', () => {
  it('groups by mode in order, then format or game, newest first', () => {
    const teams = [
      makeTeam('old', { format: 'gen9ou', updatedAt: 1 }),
      makeTeam('new', { format: 'gen9ou', updatedAt: 5 }),
      makeTeam('vgc', { format: 'gen9vgc2025regh' }),
      makeTeam('run', { mode: 'normal', format: null, game: 'emerald' }),
      makeTeam('loose', { mode: 'normal', format: null, game: null }),
      makeTeam('blank', { format: null }),
    ];
    const result = groupTeams(teams, gameName);
    expect(result.map((g) => g.mode.mode)).toEqual(['competitive', 'normal']);
    expect(result[0].groups.map((g) => g.label)).toEqual(['gen9ou', 'gen9vgc2025regh', 'No format']);
    expect(result[0].groups[0].teams.map((t) => t.id)).toEqual(['new', 'old']);
    expect(result[1].groups.map((g) => g.label)).toEqual(['Emerald', 'No game']);
  });

  it('shows format display names when it has them', () => {
    const teams = [makeTeam('a', { format: 'gen9nationaldexdoublesubers' }), makeTeam('b', { format: 'gen9retired' })];
    const formatName = (id: string) => ({ gen9nationaldexdoublesubers: '[Gen 9] National Dex Doubles Ubers' })[id] ?? id;
    expect(groupTeams(teams, gameName, formatName)[0].groups.map((g) => g.label)).toEqual(['[Gen 9] National Dex Doubles Ubers', 'gen9retired']);
  });
});

describe('createTeam', () => {
  const base = { id: 'x', name: '  ', format: ' gen9ou ', game: 'emerald', folderId: null, now: 7 };

  it('keeps only the format for competitive', () => {
    const team = createTeam({ ...base, mode: 'competitive' });
    expect(team).toMatchObject({ name: 'Untitled team', format: 'gen9ou', game: null, members: [], createdAt: 7 });
  });

  it('keeps only the game for normal run', () => {
    expect(createTeam({ ...base, mode: 'normal' })).toMatchObject({ format: null, game: 'emerald' });
  });
});

describe('duplicateTeam', () => {
  it('copies members under a new id and name without sharing objects', () => {
    const team = makeTeam('a');
    const copy = duplicateTeam(team, 'b', 99);
    expect(copy).toMatchObject({ id: 'b', name: 'Team a (copy)', createdAt: 99, updatedAt: 99 });
    copy.members[0].moves[0] = 'Splash';
    expect(team.members[0].moves[0]).toBe('Thunderbolt');
  });
});

describe('playthroughGames', () => {
  it('drops games without a dex, japan-only releases and dlc', () => {
    const v = (key: string, versionGroup: string, pokedexes = ['x']): GameVersion => ({
      key, name: key, versionGroup, generation: 1, pokedexes,
    });
    const games = playthroughGames([
      v('red', 'red-blue'), v('red-japan', 'red-green-japan'), v('xd', 'xd', []),
      v('the-teal-mask-scarlet', 'the-teal-mask'), v('scarlet', 'scarlet-violet'),
    ]);
    expect(games.map((g) => g.key)).toEqual(['red', 'scarlet']);
  });
});

describe('teamGeneration', () => {
  const emerald: GameVersion = { key: 'emerald', name: 'Emerald', versionGroup: 'emerald', generation: 3, pokedexes: ['hoenn'] };

  it('reads the format id for competitive and the game for a run', () => {
    expect(teamGeneration(makeTeam('a', { format: 'gen7ou' }), [])).toBe(7);
    expect(teamGeneration(makeTeam('a', { format: null }), [])).toBe(9);
    expect(teamGeneration(makeTeam('a', { mode: 'normal', format: null, game: 'emerald' }), [emerald])).toBe(3);
    expect(teamGeneration(makeTeam('a', { mode: 'normal', format: null, game: null }), [emerald])).toBe(9);
  });
});

describe('dlcVersions', () => {
  const v = (key: string, versionGroup: string): GameVersion => ({ key, name: key, versionGroup, generation: 8, pokedexes: [] });
  const versions = [
    v('sword', 'sword-shield'), v('the-isle-of-armor-sword', 'the-isle-of-armor'), v('the-crown-tundra-sword', 'the-crown-tundra'),
    v('the-isle-of-armor-shield', 'the-isle-of-armor'), v('ruby', 'ruby-sapphire'), v('omega-ruby', 'omega-ruby-alpha-sapphire'),
  ];

  it("finds a version's own dlc, not a remake whose key ends the same way", () => {
    expect(dlcVersions(versions, 'sword').map((x) => x.key)).toEqual(['the-isle-of-armor-sword', 'the-crown-tundra-sword']);
    expect(dlcVersions(versions, 'ruby')).toEqual([]);
  });
});
