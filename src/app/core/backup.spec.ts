import { makeMember, makeTeam } from '../data/test-teams';
import { exportBackup, parseBackup, teamFileName } from './backup';
import { GameVersion } from './team-list';

const games: GameVersion[] = [{ key: 'emerald', name: 'Emerald', versionGroup: 'emerald', generation: 3, pokedexes: ['hoenn'] }];
const folders = [{ id: 'f1', name: 'Ladder' }];

describe('backup', () => {
  const competitive = makeTeam('a', { name: 'Sand', format: 'gen9ou', folderId: 'f1', members: [makeMember(0, 'Garchomp')] });
  const normal = makeTeam('b', { name: 'Hoenn run', mode: 'normal', format: null, game: 'emerald', members: [makeMember(0, 'Mudkip')] });
  const empty = makeTeam('c', { name: 'Empty', format: null, members: [] });

  it('writes showdown headers with folders and a normal run tag', () => {
    const text = exportBackup([competitive, normal, empty], folders, games);
    expect(text).toContain('=== [gen9ou] Ladder/Sand ===\n\nGarchomp @ Light Ball');
    expect(text).toContain('=== [gen3-normal-emerald] Hoenn run ===\n\nMudkip');
    expect(text).toContain('=== Empty ===\n');
  });

  it('reads back mode, format, game, folder and sets', () => {
    const teams = parseBackup(exportBackup([competitive, normal, empty], folders, games));
    expect(teams.map(({ sets, ...rest }) => ({ ...rest, species: sets.map((s) => s.species) }))).toEqual([
      { name: 'Sand', folder: 'Ladder', mode: 'competitive', format: 'gen9ou', game: null, species: ['Garchomp'] },
      { name: 'Hoenn run', folder: null, mode: 'normal', format: null, game: 'emerald', species: ['Mudkip'] },
      { name: 'Empty', folder: null, mode: 'competitive', format: null, game: null, species: [] },
    ]);
  });

  it('reads a plain showdown export as one team', () => {
    const teams = parseBackup('Garchomp @ Choice Scarf\n- Earthquake\n\nRotom-Wash\n- Protect');
    expect(teams.length).toBe(1);
    expect(teams[0].name).toBe('Imported team');
    expect(teams[0].sets.length).toBe(2);
    expect(parseBackup('  \n')).toEqual([]);
  });

  it('makes safe file names', () => {
    expect(teamFileName('Sand: v2/final?')).toBe('Sand v2final.team');
    expect(teamFileName('???')).toBe('team.team');
  });
});
