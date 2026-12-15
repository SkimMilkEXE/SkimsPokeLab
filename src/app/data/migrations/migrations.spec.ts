import { Migration, runMigrations, SqlDb } from './migrations';

// fake db that remembers the stored version and every execute call
function fakeDb(storedVersion: number | null) {
  const executed: { query: string; values?: unknown[] }[] = [];
  const db: SqlDb = {
    async execute(query, values) {
      executed.push({ query, values });
    },
    async select<T>() {
      return [{ version: storedVersion }] as T;
    },
  };
  return { db, executed };
}

const migrations: Migration[] = [
  { version: 2, sql: 'CREATE TABLE b (id TEXT);' },
  { version: 1, sql: 'CREATE TABLE a (id TEXT);' },
];

describe('runMigrations', () => {
  it('applies every migration in version order on a new database', async () => {
    const { db, executed } = fakeDb(null);
    expect(await runMigrations(db, migrations)).toBe(2);
    expect(executed.length).toBe(3); // schema_version table + 2 migrations
    expect(executed[1].query).toContain('CREATE TABLE a');
    expect(executed[1].values?.[0]).toBe(1);
    expect(executed[2].query).toContain('CREATE TABLE b');
  });

  it('only applies migrations newer than the stored version', async () => {
    const { db, executed } = fakeDb(1);
    expect(await runMigrations(db, migrations)).toBe(2);
    expect(executed.length).toBe(2);
    expect(executed[1].query).toContain('CREATE TABLE b');
  });

  it('does nothing when up to date', async () => {
    const { db, executed } = fakeDb(2);
    expect(await runMigrations(db, migrations)).toBe(2);
    expect(executed.length).toBe(1);
  });

  it('wraps each migration in a transaction', async () => {
    const { db, executed } = fakeDb(0);
    await runMigrations(db, migrations);
    expect(executed[1].query.trim().startsWith('BEGIN;')).toBe(true);
    expect(executed[1].query.trim().endsWith('COMMIT;')).toBe(true);
  });
});
