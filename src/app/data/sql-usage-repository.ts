import { toID } from '../core/names';
import { importSql, PokemonUsage, ShareKind, UsageImport, UsageShare, UsageSource } from '../core/usage';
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
    // smogon's names can differ in punctuation from ours, so match by id
    const usage = (await this.load(source)).find((p) => toID(p.species) === toID(species));
    return usage ? { source, usage } : null;
  }

  async month(format: string): Promise<{ source: UsageSource; pokemon: PokemonUsage[] } | null> {
    const source = await this.latestSource(format);
    return source ? { source, pokemon: await this.load(source) } : null;
  }

  // every pokemon of one saved month, one query per table, most used first
  private async load(source: UsageSource): Promise<PokemonUsage[]> {
    const db = await this.db;
    const key = [source.format, source.month, source.cutoff];
    const where = 'format = $1 AND month = $2 AND cutoff = $3';
    const [rows, details, mates, counters] = await Promise.all([
      db.select<{ species: string; usage_pct: number; raw_count: number; viability_ceiling: number | null }[]>(
        `SELECT species, usage_pct, raw_count, viability_ceiling FROM usage WHERE ${where} ORDER BY usage_pct DESC`, key,
      ),
      db.select<{ species: string; kind: ShareKind; value: string; pct: number }[]>(`SELECT species, kind, value, pct FROM usage_detail WHERE ${where} ORDER BY pct DESC`, key),
      db.select<{ species: string; teammate: string; pct: number; lift: number }[]>(`SELECT species, teammate, pct, lift FROM usage_teammates WHERE ${where} ORDER BY lift DESC`, key),
      db.select<{ species: string; counter: string; score: number; pct: number; dev: number; matchups: number }[]>(
        `SELECT species, counter, score, pct, dev, matchups FROM usage_counters WHERE ${where} ORDER BY score DESC`, key,
      ),
    ]);
    const group = <T extends { species: string }>(list: T[]) => {
      const out = new Map<string, T[]>();
      for (const row of list) out.set(row.species, [...(out.get(row.species) ?? []), row]);
      return out;
    };
    const [detailsBy, matesBy, countersBy] = [group(details), group(mates), group(counters)];
    return rows.map((row) => {
      const of = (kind: ShareKind): UsageShare[] =>
        (detailsBy.get(row.species) ?? []).filter((d) => d.kind === kind).map(({ value, pct }) => ({ value, pct }));
      return {
        species: row.species,
        usagePct: row.usage_pct,
        rawCount: row.raw_count,
        viability: row.viability_ceiling,
        moves: of('move'),
        items: of('item'),
        abilities: of('ability'),
        spreads: of('spread'),
        tera: of('tera'),
        teammates: (matesBy.get(row.species) ?? []).map((m) => ({ species: m.teammate, pct: m.pct, lift: m.lift })),
        counters: (countersBy.get(row.species) ?? []).map((c) => ({ species: c.counter, score: c.score, pct: c.pct, dev: c.dev, matchups: c.matchups })),
      };
    });
  }
}
