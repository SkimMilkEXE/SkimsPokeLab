import { PokemonUsage, UsageImport, UsageSource } from '../core/usage';

export interface UsageResult {
  source: UsageSource;
  usage: PokemonUsage;
}

// smogon usage stats. abstract class doubles as the angular injection token, see provideRepositories
export abstract class UsageRepository {
  abstract latestSource(format: string): Promise<UsageSource | null>; // newest month saved for the format
  abstract saveImport(imp: UsageImport): Promise<void>; // replaces that month, keeps only the newest few
  abstract pokemon(format: string, species: string): Promise<UsageResult | null>; // from the newest month
  // every pokemon's usage % in the newest month, keyed by id (toID of the species)
  abstract month(format: string): Promise<{ source: UsageSource; pokemon: PokemonUsage[] } | null>; // the whole newest month
  abstract ranking(format: string): Promise<{ source: UsageSource; usage: Map<string, number> } | null>;
}
