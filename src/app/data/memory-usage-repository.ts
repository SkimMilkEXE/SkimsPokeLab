import { toID } from '../core/names';
import { PokemonUsage, USAGE_LIMITS, UsageImport, UsageSource } from '../core/usage';
import { UsageRepository, UsageResult } from './usage-repository';

// in-memory stand-in for the browser (npm start) and tests. starts empty: smogon is only downloaded in the desktop app
export class MemoryUsageRepository extends UsageRepository {
  private imports: UsageImport[] = [];

  private newest(format: string): UsageImport | null {
    return this.imports.filter((i) => i.source.format === format)
      .sort((a, b) => b.source.month.localeCompare(a.source.month) || b.source.cutoff - a.source.cutoff)[0] ?? null;
  }

  async latestSource(format: string): Promise<UsageSource | null> {
    const found = this.newest(format);
    return found ? { ...found.source } : null;
  }

  async saveImport(imp: UsageImport): Promise<void> {
    const { format, month, cutoff } = imp.source;
    this.imports = this.imports.filter((i) => !(i.source.format === format && i.source.month === month && i.source.cutoff === cutoff));
    this.imports.push(structuredClone(imp));
    const keep = [...new Set(this.imports.filter((i) => i.source.format === format).map((i) => i.source.month))]
      .sort().reverse().slice(0, USAGE_LIMITS.keepMonths);
    this.imports = this.imports.filter((i) => i.source.format !== format || keep.includes(i.source.month));
  }

  async ranking(format: string): Promise<{ source: UsageSource; usage: Map<string, number> } | null> {
    const found = this.newest(format);
    return found ? { source: { ...found.source }, usage: new Map(found.pokemon.map((p) => [toID(p.species), p.usagePct])) } : null;
  }

  async month(format: string): Promise<{ source: UsageSource; pokemon: PokemonUsage[] } | null> {
    const found = this.newest(format);
    return found ? structuredClone({ source: found.source, pokemon: found.pokemon }) : null;
  }

  async pokemon(format: string, species: string): Promise<UsageResult | null> {
    const found = this.newest(format);
    const usage = found?.pokemon.find((p) => toID(p.species) === toID(species));
    return found && usage ? { source: { ...found.source }, usage: structuredClone(usage) } : null;
  }
}
