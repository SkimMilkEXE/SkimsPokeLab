import { toID } from '../core/names';
import { importSql, ShareKind, UsageImport, UsageShare, UsageSource } from '../core/usage';
import { SqlDb } from './migrations/migrations';
import { UsageRepository, UsageResult } from './usage-repository';

// sqlite-backed usage stats
export class SqlUsageRepository extends UsageRepository {
  constructor(private readonly db: Promise<SqlDb>) {
    super();
  }

  async latestSource(format: string): Promise<UsageSource | null> {
    const db = await this.db;
    const [row] = await db.select<UsageSource[]>(
      'SELECT format, month, cutoff, battles FROM stats_meta WHERE format = $1 ORDER BY month DESC, cutoff DESC LIMIT 1', [format],
    );
    return row ?? null;
  }

  // one execute call so it's one transaction, see importSql
  async saveImport(imp: UsageImport): Promise<void> {
    await (await this.db).execute(importSql(imp));
  }

  async ranking(format: string): Promise<{ source: UsageSource; usage: Map<string, number> } | null> {
    const source = await this.latestSource(format);
    if (!source) return null;
    const rows = await (await this.db).select<{ species: string; usage_pct: number }[]>(
      'SELECT species, usage_pct FROM usage WHERE format = $1 AND month = $2 AND cutoff = $3', [source.format, source.month, source.cutoff],
    );
    return { source, usage: new Map(rows.map((r) => [toID(r.species), r.usage_pct])) };
  }

  async pokemon(format: string, species: string): Promise<UsageResult | null> {
    const source = await this.latestSource(format);
    if (!source) return null;
    const db = await this.db;
    const key = [source.format, source.month, source.cutoff];
    // smogon's names can differ in punctuation from ours, so match by id
    const rows = await db.select<{ species: string; usage_pct: number; raw_count: number; viability_ceiling: number | null }[]>(
      'SELECT species, usage_pct, raw_count, viability_ceiling FROM usage WHERE format = $1 AND month = $2 AND cutoff = $3', key,
    );
    const row = rows.find((r) => toID(r.species) === toID(species));
    if (!row) return null;
    const params = [...key, row.species];
    const where = 'format = $1 AND month = $2 AND cutoff = $3 AND species = $4';
    const [details, mates, counters] = await Promise.all([
      db.select<{ kind: ShareKind; value: string; pct: number }[]>(`SELECT kind, value, pct FROM usage_detail WHERE ${where} ORDER BY pct DESC`, params),
      db.select<{ teammate: string; pct: number; lift: number }[]>(`SELECT teammate, pct, lift FROM usage_teammates WHERE ${where} ORDER BY lift DESC`, params),
      db.select<{ counter: string; score: number; pct: number; dev: number; matchups: number }[]>(
        `SELECT counter, score, pct, dev, matchups FROM usage_counters WHERE ${where} ORDER BY score DESC`, params,
      ),
    ]);
    const of = (kind: ShareKind): UsageShare[] => details.filter((d) => d.kind === kind).map(({ value, pct }) => ({ value, pct }));
    return {
      source,
      usage: {
        species: row.species,
        usagePct: row.usage_pct,
        rawCount: row.raw_count,
        viability: row.viability_ceiling,
        moves: of('move'),
        items: of('item'),
        abilities: of('ability'),
        spreads: of('spread'),
        tera: of('tera'),
        teammates: mates.map((m) => ({ species: m.teammate, pct: m.pct, lift: m.lift })),
        counters: counters.map((c) => ({ species: c.counter, score: c.score, pct: c.pct, dev: c.dev, matchups: c.matchups })),
      },
    };
  }
}
