import { SqlDb } from './migrations/migrations';
import { SqlTeamRepository } from './sql-team-repository';
import { makeTeam } from './test-teams';

// records queries and answers selects with canned rows
function fakeDb(rows: Record<string, unknown[]> = {}) {
  const executed: { query: string; values: unknown[] }[] = [];
  const db: SqlDb = {
    async execute(query, values = []) {
      executed.push({ query, values });
    },
    async select<T>(query: string) {
      const table = query.includes('team_members') ? 'team_members' : 'teams';
      return (rows[table] ?? []) as T;
    },
  };
  return { db, executed };
}

describe('SqlTeamRepository', () => {
  it('saves a team in one transaction with every placeholder bound', async () => {
    const { db, executed } = fakeDb();
    const team = makeTeam('t1');
    await new SqlTeamRepository(Promise.resolve(db)).saveTeam(team);

    expect(executed.length).toBe(1);
    const { query, values } = executed[0];
    expect(query).toContain('BEGIN IMMEDIATE');
    expect(query).toContain('COMMIT');

    const used = [...query.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
    expect(Math.max(...used)).toBe(values.length); // 9 team values + 12 per member
    expect(values.length).toBe(9 + 12 * team.members.length);
    expect(values).toContain(JSON.stringify(team.members[1].evs));
  });

  it('skips the member insert for an empty team', async () => {
    const { db, executed } = fakeDb();
    await new SqlTeamRepository(Promise.resolve(db)).saveTeam(makeTeam('t1', { members: [] }));
    expect(executed[0].query).not.toContain('INSERT OR ROLLBACK INTO team_members');
  });

  it('maps rows back to a team', async () => {
    const team = makeTeam('t1');
    const { db } = fakeDb({
      teams: [{
        id: 't1', name: team.name, mode: team.mode, format: team.format, game: null, run_id: null,
        folder_id: null, created_at: 1000, updated_at: 1000,
      }],
      team_members: team.members.map((m) => ({
        team_id: 't1', slot: m.slot, species: m.species, nickname: m.nickname, level: m.level, item: m.item,
        ability: m.ability, nature: m.nature, tera_type: m.teraType,
        moves: JSON.stringify(m.moves), evs: JSON.stringify(m.evs), ivs: JSON.stringify(m.ivs),
      })),
    });
    expect(await new SqlTeamRepository(Promise.resolve(db)).getTeam('t1')).toEqual(team);
  });
});
