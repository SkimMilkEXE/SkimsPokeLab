import { MemoryRunRepository } from './memory-run-repository';
import { MemoryTeamRepository } from './memory-team-repository';
import { makeTeam } from './test-teams';
import { makeCatch, makeRun } from './test-runs';
import { RunPartner } from '../core/soul-link';

const partner = (runId: string): RunPartner => ({
  runId, partnerRunId: 'theirs', trainer: 'May', changedAt: 10, importedAt: 20,
  snapshot: { runId: 'theirs', trainer: 'May', game: 'sapphire', rules: makeRun('x').rules, sentAt: 10, pokemon: [], encounters: [], bosses: [] },
});


async function setup() {
  const teams = new MemoryTeamRepository();
  const repo = new MemoryRunRepository(teams);
  await repo.saveRun(makeRun('r1'));
  return { teams, repo };
}

describe('MemoryRunRepository', () => {
  it('saves and lists runs, newest change first, as copies', async () => {
    const { repo } = await setup();
    await repo.saveRun(makeRun('r2', { updatedAt: 2000 }));
    const runs = await repo.listRuns();
    expect(runs.map((r) => r.id)).toEqual(['r2', 'r1']);
    runs[0].rules.dupes = false;
    expect((await repo.getRun('r2'))?.rules.dupes).toBe(true);
  });

  it('keeps one pokemon per party slot, and slots only in the party', async () => {
    const { repo } = await setup();
    await repo.savePokemon(makeCatch('a', 'r1', { status: 'party', partySlot: 0 }));
    await expect(repo.savePokemon(makeCatch('b', 'r1', { status: 'party', partySlot: 0 }))).rejects.toThrow();
    await expect(repo.savePokemon(makeCatch('c', 'r1', { status: 'box', partySlot: 1 }))).rejects.toThrow();
    await expect(repo.savePokemon(makeCatch('d', 'r1', { status: 'party', partySlot: null }))).rejects.toThrow();
    await repo.savePokemon(makeCatch('a', 'r1', { status: 'party', partySlot: 0, level: 9 })); // same one again is fine
    expect((await repo.listPokemon('r1')).map((p) => p.level)).toEqual([9]);
  });

  it('refuses rows for a run that does not exist', async () => {
    const { repo } = await setup();
    await expect(repo.savePokemon(makeCatch('a', 'nope'))).rejects.toThrow();
    await expect(repo.saveEncounter({ runId: 'nope', area: 'Route 101', species: null, outcome: 'failed', runPokemonId: null })).rejects.toThrow();
  });

  it('replaces the encounter for an area and unlinks it when the pokemon goes', async () => {
    const { repo } = await setup();
    await repo.savePokemon(makeCatch('a', 'r1'));
    await repo.saveEncounter({ runId: 'r1', area: 'Route 101', species: 'Poochyena', outcome: 'fled', runPokemonId: null });
    await repo.saveEncounter({ runId: 'r1', area: 'Route 101', species: 'Mudkip', outcome: 'caught', runPokemonId: 'a' });
    await repo.deletePokemon('a');
    expect(await repo.listEncounters('r1')).toEqual([
      { runId: 'r1', area: 'Route 101', species: 'Mudkip', outcome: 'caught', runPokemonId: null },
    ]);
  });

  it('marks and un-marks bosses', async () => {
    const { repo } = await setup();
    await repo.setBossBeaten('r1', 'roxanne', 5);
    expect(await repo.listBosses('r1')).toEqual([{ runId: 'r1', bossId: 'roxanne', beatenAt: 5 }]);
    await repo.setBossBeaten('r1', 'roxanne', null);
    expect(await repo.listBosses('r1')).toEqual([]);
  });

  it('deleting a run removes its rows and its party team, nothing else', async () => {
    const { teams, repo } = await setup();
    await repo.saveRun(makeRun('r2'));
    await teams.saveTeam(makeTeam('party', { mode: 'nuzlocke', runId: 'r1' }));
    await teams.saveTeam(makeTeam('other'));
    await repo.savePokemon(makeCatch('a', 'r1'));
    await repo.savePokemon(makeCatch('b', 'r2'));
    await repo.setBossBeaten('r1', 'roxanne', 5);

    await repo.deleteRun('r1');
    expect((await repo.listRuns()).map((r) => r.id)).toEqual(['r2']);
    expect(await repo.listPokemon('r1')).toEqual([]);
    expect(await repo.listBosses('r1')).toEqual([]);
    expect((await repo.listPokemon('r2')).length).toBe(1);
    expect((await teams.listTeams()).map((t) => t.id)).toEqual(['other']);
  });

  it('keeps one soul link partner and manual area links per run, removed together and with the run', async () => {
    const { repo } = await setup();
    await repo.savePartner(partner('r1'));
    await repo.saveLink('r1', { myArea: 'Mt. Pyre', partnerArea: 'Mount Pyre' });
    await repo.saveLink('r1', { myArea: 'Mt. Pyre', partnerArea: 'Pyre' });
    expect((await repo.getPartner('r1'))?.trainer).toBe('May');
    expect(await repo.listLinks('r1')).toEqual([{ myArea: 'Mt. Pyre', partnerArea: 'Pyre' }]);
    await repo.removePartner('r1');
    expect(await repo.getPartner('r1')).toBeNull();
    expect(await repo.listLinks('r1')).toEqual([]);
    await repo.savePartner(partner('r1'));
    await repo.deleteRun('r1');
    expect(await repo.getPartner('r1')).toBeNull();
    await expect(repo.savePartner(partner('nope'))).rejects.toThrow();
  });
});
