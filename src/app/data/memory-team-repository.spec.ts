import { MemoryTeamRepository } from './memory-team-repository';
import { makeTeam } from './test-teams';

describe('MemoryTeamRepository', () => {
  let repo: MemoryTeamRepository;

  beforeEach(() => {
    repo = new MemoryTeamRepository();
  });

  it('saves and loads a team with its members', async () => {
    const team = makeTeam('t1');
    await repo.saveTeam(team);
    expect(await repo.getTeam('t1')).toEqual(team);
    expect(await repo.getTeam('missing')).toBeNull();
  });

  it('returns copies, so editing a result does not change stored data', async () => {
    await repo.saveTeam(makeTeam('t1'));
    const loaded = await repo.getTeam('t1');
    loaded!.members[0].moves[0] = 'Splash';
    expect((await repo.getTeam('t1'))!.members[0].moves[0]).toBe('Thunderbolt');
  });

  it('lists teams newest first', async () => {
    await repo.saveTeam(makeTeam('old', { updatedAt: 1 }));
    await repo.saveTeam(makeTeam('new', { updatedAt: 2 }));
    expect((await repo.listTeams()).map((t) => t.id)).toEqual(['new', 'old']);
  });

  it('deletes a team', async () => {
    await repo.saveTeam(makeTeam('t1'));
    await repo.deleteTeam('t1');
    expect(await repo.listTeams()).toEqual([]);
  });

  it('moves teams out of a deleted folder', async () => {
    await repo.saveFolder({ id: 'f1', name: 'VGC' });
    await repo.saveTeam(makeTeam('t1', { folderId: 'f1' }));
    await repo.deleteFolder('f1');
    expect(await repo.listFolders()).toEqual([]);
    expect((await repo.getTeam('t1'))!.folderId).toBeNull();
  });

  it('rejects duplicate folder names and unknown folders', async () => {
    await repo.saveFolder({ id: 'f1', name: 'VGC' });
    await expect(repo.saveFolder({ id: 'f2', name: 'VGC' })).rejects.toThrow();
    await expect(repo.saveTeam(makeTeam('t1', { folderId: 'nope' }))).rejects.toThrow();
  });
});
