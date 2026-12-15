import { Provider } from '@angular/core';
import { isTauri } from '@tauri-apps/api/core';
import { MemoryTeamRepository } from './memory-team-repository';
import { runMigrations, SqlDb } from './migrations/migrations';
import { SqlTeamRepository } from './sql-team-repository';
import { TeamRepository } from './team-repository';

// the plugin puts it in the app config folder (%AppData%\dev.skimmilkexe.pokelab on windows)
const DB_URL = 'sqlite:pokelab.db';

// opens the database once and brings the schema up to date before any repository query runs
async function openDatabase(): Promise<SqlDb> {
  const { default: Database } = await import('@tauri-apps/plugin-sql');
  const db = await Database.load(DB_URL);
  await runMigrations(db);
  return db;
}

// real sqlite inside the desktop app, in-memory mock in a plain browser (npm start)
export function provideRepositories(): Provider[] {
  return [
    {
      provide: TeamRepository,
      useFactory: () => (isTauri() ? new SqlTeamRepository(openDatabase()) : new MemoryTeamRepository()),
    },
  ];
}
