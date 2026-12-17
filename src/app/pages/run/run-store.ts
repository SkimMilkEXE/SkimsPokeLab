import { inject, Injectable, signal } from '@angular/core';
import { RunEncounter, RunPokemon, Team } from '../../core/models';
import { RunRepository } from '../../data/run-repository';
import { TeamRepository } from '../../data/team-repository';

// one run's catches, encounters and party team, shared by the run screen's panels so a catch logged in
// encounters shows in the box straight away. provided by RunPage, so it lives as long as the page
@Injectable()
export class RunStore {
  private readonly runs = inject(RunRepository);
  private readonly teams = inject(TeamRepository);

  readonly encounters = signal<RunEncounter[]>([]);
  readonly caught = signal<RunPokemon[]>([]);
  readonly party = signal<Team | null>(null);

  async load(runId: string): Promise<void> {
    const [encounters, caught, teams] = await Promise.all([
      this.runs.listEncounters(runId), this.runs.listPokemon(runId), this.teams.listTeams(),
    ]);
    this.encounters.set(encounters);
    this.caught.set(caught);
    this.party.set(teams.find((t) => t.runId === runId) ?? null);
  }

  async savePokemon(pokemon: RunPokemon): Promise<void> {
    await this.runs.savePokemon(pokemon);
    this.caught.update((list) => [...list.filter((p) => p.id !== pokemon.id), pokemon]);
  }

  async deletePokemon(id: string): Promise<void> {
    await this.runs.deletePokemon(id);
    this.caught.update((list) => list.filter((p) => p.id !== id));
  }

  async saveEncounter(encounter: RunEncounter): Promise<void> {
    await this.runs.saveEncounter(encounter);
    this.encounters.update((list) => [...list.filter((e) => e.area !== encounter.area), encounter]);
  }

  async deleteEncounter(encounter: RunEncounter): Promise<void> {
    await this.runs.deleteEncounter(encounter.runId, encounter.area);
    this.encounters.update((list) => list.filter((e) => e.area !== encounter.area));
  }

  // a party move changes the catch and the party team together. if either save fails, call load to show what's saved
  async move(pokemon: RunPokemon, team: Team): Promise<void> {
    const saved = { ...team, updatedAt: Date.now() };
    await this.teams.saveTeam(saved);
    this.party.set(saved);
    await this.savePokemon(pokemon);
  }
}
