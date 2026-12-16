import { Run, RunBoss, RunEncounter, RunPokemon } from '../core/models';

// nuzlocke runs and everything logged in them. the party team itself goes through TeamRepository.
// abstract class doubles as the angular injection token, see provideRepositories
export abstract class RunRepository {
  abstract listRuns(): Promise<Run[]>; // newest change first
  abstract getRun(id: string): Promise<Run | null>;
  abstract saveRun(run: Run): Promise<void>; // insert or replace
  abstract deleteRun(id: string): Promise<void>; // with its catches, encounters, bosses and party team

  abstract listPokemon(runId: string): Promise<RunPokemon[]>; // in catch order
  abstract savePokemon(pokemon: RunPokemon): Promise<void>;
  abstract deletePokemon(id: string): Promise<void>; // its encounter stays, unlinked

  abstract listEncounters(runId: string): Promise<RunEncounter[]>;
  abstract saveEncounter(encounter: RunEncounter): Promise<void>; // one per area, replaces
  abstract deleteEncounter(runId: string, area: string): Promise<void>;

  abstract listBosses(runId: string): Promise<RunBoss[]>; // the beaten ones
  abstract setBossBeaten(runId: string, bossId: string, beatenAt: number | null): Promise<void>; // null un-marks it
}
