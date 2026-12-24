import { SqlDb } from './migrations/migrations';
import { SqlRunRepository } from './sql-run-repository';
import { makeCatch, makeRun } from './test-runs';
import { makeMember } from './test-teams';
import { RunPartner } from '../core/soul-link';

const partner = (runId: string): RunPartner => ({
  runId, partnerRunId: 'theirs', trainer: 'May', changedAt: 10, importedAt: 20,
  snapshot: { runId: 'theirs', trainer: 'May', game: 'sapphire', rules: makeRun('x').rules, sentAt: 10, pokemon: [], encounters: [], bosses: [] },
});


// records queries and answers selects with canned rows
function fakeDb(rows: unknown[] = []) {
  const executed: { query: string; values: unknown[] }[] = [];
  const db: SqlDb = {
    async execute(query, values = []) {
      executed.push({ query, values });
    },
    async select<T>() {
      return rows as T;
    },
  };
  return { db, executed };
}

// every $n used in the query is bound, and nothing extra
function bindsMatch({ query, values }: { query: string; values: unknown[] }): boolean {
  const used = [...query.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
  return Math.max(...used) === values.length;
}

describe('SqlRunRepository', () => {
  it('binds every placeholder when saving', async () => {
    const { db, executed } = fakeDb();
    const repo = new SqlRunRepository(Promise.resolve(db));
    await repo.saveRun(makeRun('r1'));
    await repo.savePokemon(makeCatch('a', 'r1', { set: makeMember(0, 'Mudkip') }));
    await repo.saveEncounter({ runId: 'r1', area: 'Route 101', species: 'Mudkip', outcome: 'caught', runPokemonId: 'a' });
    await repo.setBossBeaten('r1', 'roxanne', 5);
    await repo.setBossBeaten('r1', 'roxanne', null);
    expect(executed.length).toBe(5);
    expect(executed.every(bindsMatch)).toBe(true);
    expect(executed[4].query).toContain('DELETE FROM run_bosses');
  });

  it('maps a run row back', async () => {
    const run = makeRun('r1');
    const { db } = fakeDb([{
      id: 'r1', name: run.name, game: run.game, rules: JSON.stringify(run.rules), status: 'active', created_at: 1000, updated_at: 1000,
    }]);
    expect(await new SqlRunRepository(Promise.resolve(db)).getRun('r1')).toEqual(run);
  });

  it('maps a pokemon row back, set and shiny flag included', async () => {
    const caught = makeCatch('a', 'r1', { shiny: true, status: 'party', partySlot: 2, set: makeMember(2, 'Mudkip') });
    const { db } = fakeDb([{
      id: 'a', run_id: 'r1', species: 'Mudkip', nickname: 'Mud', level: 5, area: 'Route 101', shiny: 1, status: 'party',
      party_slot: 2, died_at: null, died_to: null, set_json: JSON.stringify(caught.set), caught_at: 1000,
    }]);
    expect(await new SqlRunRepository(Promise.resolve(db)).listPokemon('r1')).toEqual([caught]);
  });

  it('saves and reads a soul link partner and its area links', async () => {
    const { db, executed } = fakeDb();
    const repo = new SqlRunRepository(Promise.resolve(db));
    await repo.savePartner(partner('r1'));
    await repo.saveLink('r1', { myArea: 'A', partnerArea: 'B' });
    await repo.deleteLink('r1', 'A');
    await repo.removePartner('r1');
    expect(executed.every(bindsMatch)).toBe(true);
    const p = partner('r1');
    const { db: read } = fakeDb([{
      run_id: 'r1', partner_run_id: 'theirs', trainer: 'May', snapshot_json: JSON.stringify(p.snapshot), changed_at: 10, imported_at: 20,
    }]);
    expect(await new SqlRunRepository(Promise.resolve(read)).getPartner('r1')).toEqual(p);
  });
});
