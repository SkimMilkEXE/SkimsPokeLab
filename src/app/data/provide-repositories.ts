import { inject, Provider } from '@angular/core';
import { isTauri } from '@tauri-apps/api/core';
import { MemoryRunRepository } from './memory-run-repository';
import { MemoryTeamRepository } from './memory-team-repository';
import { MemoryUsageRepository } from './memory-usage-repository';
import { runMigrations, SqlDb } from './migrations/migrations';
import { RunRepository } from './run-repository';
import { SqlRunRepository } from './sql-run-repository';
import { SqlTeamRepository } from './sql-team-repository';
import { SqlUsageRepository } from './sql-usage-repository';
import { TeamRepository } from './team-repository';
import { UsageRepository } from './usage-repository';

// the plugin puts it in the app config folder (%AppData%\dev.skimmilkexe.pokelab on windows)
const DB_URL = 'sqlite:pokelab.db';

// opens the database once and brings the schema up to date before any repository query runs.
// every repository shares the same promise
let database: Promise<SqlDb> | null = null;
function openDatabase(): Promise<SqlDb> {
  database ??= (async () => {
    const { default: Database } = await import('@tauri-apps/plugin-sql');
    const db = await Database.load(DB_URL);
    await runMigrations(db);
    return db;
  })();
  return database;
}

// real sqlite inside the desktop app, in-memory mock in a plain browser (npm start)
export function provideRepositories(): Provider[] {
  return [
    {
      provide: TeamRepository,
      useFactory: () => (isTauri() ? new SqlTeamRepository(openDatabase()) : new MemoryTeamRepository()),
    },
    {
      provide: UsageRepository,
      useFactory: () => (isTauri() ? new SqlUsageRepository(openDatabase()) : new MemoryUsageRepository()),
    },
    {
      provide: RunRepository,
      // the mock needs the teams so deleting a run also deletes its party team
      useFactory: () => (isTauri() ? new SqlRunRepository(openDatabase()) : new MemoryRunRepository(inject(TeamRepository))),
    },
  ];
}
