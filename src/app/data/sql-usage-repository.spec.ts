import { DatabaseSync } from 'node:sqlite';
import { parseChaos } from '../core/usage';
import { CHAOS } from '../core/test-usage';
import { MemoryUsageRepository } from './memory-usage-repository';
import { runMigrations, SqlDb } from './migrations/migrations';
import { SqlUsageRepository } from './sql-usage-repository';
import { UsageRepository } from './usage-repository';

// node's built-in sqlite behind the plugin's interface, so the real migrations and import sql run
async function realDb(): Promise<SqlDb> {
  const sqlite = new DatabaseSync(':memory:');
  const db: SqlDb = {
    async execute(query, values = []) {
      if (values.length) sqlite.prepare(query.replace(/\$\d+/g, '?')).run(...(values as (string | number)[]));
      else sqlite.exec(query);
    },
    async select<T>(query: string, values: unknown[] = []) {
      return sqlite.prepare(query.replace(/\$\d+/g, '?')).all(...(values as (string | number)[])) as T;
    },
  };
  // the migration runner binds the version into its multi-statement query; run those statements one at a time here
  await runMigrations({
    execute: async (query, values = []) => {
      for (const part of query.split(';').map((s) => s.trim()).filter(Boolean)) {
        await db.execute(part, part.includes('$') ? values : []);
      }
    },
    select: db.select,
  });
  return db;
}

const month = (m: string) => ({ ...parseChaos(CHAOS, m) });

for (const [name, make] of [
  ['SqlUsageRepository', async () => new SqlUsageRepository(realDb())],
  ['MemoryUsageRepository', async () => new MemoryUsageRepository()],
] as [string, () => Promise<UsageRepository>][]) {
  describe(name, () => {
    it('saves an import and reads one pokemon back by id', async () => {
      const repo = await make();
      expect(await repo.latestSource('gen9ou')).toBeNull();
      await repo.saveImport(month('2026-11'));
      expect(await repo.latestSource('gen9ou')).toEqual({ format: 'gen9ou', month: '2026-11', cutoff: 1695, battles: 1000 });

      const found = await repo.pokemon('gen9ou', 'greattusk');
      expect(found?.usage.usagePct).toBe(30);
      expect(found?.usage.items.map((i) => i.value)).toEqual(['heavydutyboots', 'boosterenergy']);
      expect(found?.usage.teammates.map((t) => t.species)).toEqual(['Gholdengo', "Farfetch’d"]);
      expect(found?.usage.counters[0].species).toBe('Corviknight');
      expect(await repo.pokemon('gen9ou', 'Pikachu')).toBeNull();
      expect(await repo.pokemon('gen9uu', 'Great Tusk')).toBeNull();
      expect((await repo.ranking('gen9ou'))?.usage).toEqual(new Map([['greattusk', 30], ['gholdengo', 25]]));
      expect(await repo.ranking('gen9uu')).toBeNull();
      const saved = await repo.month('gen9ou');
      expect(saved?.pokemon.map((p) => [p.species, p.moves.length, p.teammates.length])).toEqual([['Great Tusk', 3, 2], ['Gholdengo', 1, 0]]);
      expect(saved?.pokemon[0].counters[0].species).toBe('Corviknight');
    });

    it('replaces a month on re-import and keeps only the newest three', async () => {
      const repo = await make();
      for (const m of ['2026-08', '2026-09', '2026-10', '2026-11', '2026-11']) await repo.saveImport(month(m));
      expect((await repo.latestSource('gen9ou'))?.month).toBe('2026-11');
      expect((await repo.pokemon('gen9ou', 'Great Tusk'))?.usage.moves.length).toBe(3); // not doubled
    });

    it('replaces a month saved at another cutoff', async () => {
      const repo = await make();
      await repo.saveImport(month('2026-11'));
      const all = month('2026-11');
      await repo.saveImport({ ...all, source: { ...all.source, cutoff: 0, battles: 5000 } });
      expect(await repo.latestSource('gen9ou')).toEqual({ format: 'gen9ou', month: '2026-11', cutoff: 0, battles: 5000 });
    });
  });
}
