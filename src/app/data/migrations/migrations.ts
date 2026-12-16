// numbered schema migrations. never edit one that has shipped, add a new one instead

export interface Migration {
  version: number;
  sql: string;
}

// the small part of the sql plugin's Database the runner and repository need, so tests can fake it
export interface SqlDb {
  execute(query: string, bindValues?: unknown[]): Promise<unknown>;
  select<T>(query: string, bindValues?: unknown[]): Promise<T>;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    // runs.run_id and the smogon usage tables come in later migrations with their milestones
    sql: `
      CREATE TABLE folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE
      );
      CREATE TABLE teams (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('competitive','normal','nuzlocke')),
        format TEXT,
        game TEXT,
        folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE team_members (
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        slot INTEGER NOT NULL CHECK (slot BETWEEN 0 AND 5),
        species TEXT NOT NULL,
        nickname TEXT,
        level INTEGER NOT NULL DEFAULT 100,
        item TEXT,
        ability TEXT,
        nature TEXT,
        tera_type TEXT,
        moves TEXT NOT NULL,
        evs TEXT NOT NULL,
        ivs TEXT NOT NULL,
        PRIMARY KEY (team_id, slot)
      );`,
  },
  {
    version: 2,
    // smogon usage stats (milestone 4). species are smogon's display names; values are smogon ids
    sql: `
      CREATE TABLE stats_meta (
        format TEXT NOT NULL,
        month TEXT NOT NULL,
        cutoff INTEGER NOT NULL,
        battles INTEGER NOT NULL,
        imported_at INTEGER NOT NULL,
        PRIMARY KEY (format, month, cutoff)
      );
      CREATE TABLE usage (
        format TEXT NOT NULL, month TEXT NOT NULL, cutoff INTEGER NOT NULL, species TEXT NOT NULL,
        usage_pct REAL NOT NULL,
        raw_count INTEGER NOT NULL,
        viability_ceiling INTEGER,
        PRIMARY KEY (format, month, cutoff, species)
      );
      CREATE TABLE usage_detail (
        format TEXT NOT NULL, month TEXT NOT NULL, cutoff INTEGER NOT NULL, species TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('move','item','ability','spread','tera')),
        value TEXT NOT NULL,
        pct REAL NOT NULL,
        PRIMARY KEY (format, month, cutoff, species, kind, value)
      );
      CREATE TABLE usage_teammates (
        format TEXT NOT NULL, month TEXT NOT NULL, cutoff INTEGER NOT NULL, species TEXT NOT NULL,
        teammate TEXT NOT NULL,
        pct REAL NOT NULL,
        lift REAL NOT NULL,
        PRIMARY KEY (format, month, cutoff, species, teammate)
      );
      CREATE TABLE usage_counters (
        format TEXT NOT NULL, month TEXT NOT NULL, cutoff INTEGER NOT NULL, species TEXT NOT NULL,
        counter TEXT NOT NULL,
        score REAL NOT NULL,
        pct REAL NOT NULL,
        dev REAL NOT NULL,
        matchups INTEGER NOT NULL,
        PRIMARY KEY (format, month, cutoff, species, counter)
      );
      CREATE INDEX idx_usage_rank ON usage(format, month, cutoff, usage_pct DESC);`,
  },
];

// applies every migration newer than the stored schema_version, each in its own transaction
export async function runMigrations(db: SqlDb, migrations: Migration[] = MIGRATIONS): Promise<number> {
  await db.execute(
    'CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)',
  );
  const rows = await db.select<{ version: number | null }[]>('SELECT MAX(version) AS version FROM schema_version');
  let current = rows[0]?.version ?? 0;

  const pending = [...migrations].sort((a, b) => a.version - b.version).filter((m) => m.version > current);
  for (const migration of pending) {
    // one execute call = one pooled connection, so BEGIN/COMMIT really wrap the whole migration
    await db.execute(
      `BEGIN;
       ${migration.sql}
       INSERT INTO schema_version (version, applied_at) VALUES ($1, $2);
       COMMIT;`,
      [migration.version, Date.now()],
    );
    current = migration.version;
  }
  return current;
}
