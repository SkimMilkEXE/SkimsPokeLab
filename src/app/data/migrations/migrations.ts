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
  {
    version: 3,
    // nuzlocke runs (milestone 8). only adds tables and one nullable column, saved teams are untouched.
    // a run's party is a nuzlocke team pointing at it through teams.run_id
    sql: `
      CREATE TABLE runs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        game TEXT NOT NULL,
        rules TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','won','lost','abandoned')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE run_pokemon (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        species TEXT NOT NULL,
        nickname TEXT,
        level INTEGER CHECK (level BETWEEN 1 AND 100),
        area TEXT NOT NULL,
        shiny INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK (status IN ('party','box','dead','released')),
        party_slot INTEGER CHECK (party_slot BETWEEN 0 AND 5),
        died_at TEXT,
        died_to TEXT,
        set_json TEXT,
        caught_at INTEGER NOT NULL,
        CHECK ((status = 'party') = (party_slot IS NOT NULL))
      );
      CREATE INDEX idx_run_pokemon_run ON run_pokemon(run_id);
      CREATE UNIQUE INDEX idx_run_party_slot ON run_pokemon(run_id, party_slot) WHERE party_slot IS NOT NULL;
      CREATE TABLE run_encounters (
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        area TEXT NOT NULL,
        species TEXT,
        outcome TEXT NOT NULL CHECK (outcome IN ('caught','failed','fled','skipped','dupe')),
        run_pokemon_id TEXT REFERENCES run_pokemon(id) ON DELETE SET NULL,
        PRIMARY KEY (run_id, area)
      );
      CREATE TABLE run_bosses (
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        boss_id TEXT NOT NULL,
        beaten_at INTEGER NOT NULL,
        PRIMARY KEY (run_id, boss_id)
      );
      ALTER TABLE teams ADD COLUMN run_id TEXT REFERENCES runs(id) ON DELETE CASCADE;`,
  },
  {
    version: 4,
    // shiny team members. one new column with a default, saved members become not shiny
    sql: `ALTER TABLE team_members ADD COLUMN shiny INTEGER NOT NULL DEFAULT 0;`,
  },
  {
    version: 5,
    // soul link (plan 16.3.1). only adds tables: a run's partner (their last share code) and manual area pairs
    sql: `
      CREATE TABLE run_partners (
        run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
        partner_run_id TEXT NOT NULL,
        trainer TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        changed_at INTEGER NOT NULL,
        imported_at INTEGER NOT NULL
      );
      CREATE TABLE run_links (
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        my_area TEXT NOT NULL,
        partner_area TEXT NOT NULL,
        PRIMARY KEY (run_id, my_area)
      );`,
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
