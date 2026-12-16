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
}
