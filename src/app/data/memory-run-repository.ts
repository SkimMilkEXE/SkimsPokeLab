import { Run, RunBoss, RunEncounter, RunPokemon } from '../core/models';
import { AreaLink, RunPartner } from '../core/soul-link';
import { RunRepository } from './run-repository';
import { TeamRepository } from './team-repository';

// in-memory stand-in for the browser (npm start) and tests, with the same rules as the sql tables.
// it takes the team repository so deleting a run also deletes its party team, like the sql cascade
export class MemoryRunRepository extends RunRepository {
  private runs = new Map<string, Run>();
  private pokemon = new Map<string, RunPokemon>();
  private encounters = new Map<string, RunEncounter>(); // key: run id + area
  private bosses = new Map<string, RunBoss>(); // key: run id + boss id
  private partners = new Map<string, RunPartner>(); // key: run id
  private links = new Map<string, AreaLink[]>(); // key: run id

  constructor(private readonly teams: TeamRepository) {
    super();
  }

  async listRuns(): Promise<Run[]> {
    return [...this.runs.values()].sort((a, b) => b.updatedAt - a.updatedAt).map((r) => structuredClone(r));
  }

  async getRun(id: string): Promise<Run | null> {
    const run = this.runs.get(id);
    return run ? structuredClone(run) : null;
  }

  async saveRun(run: Run): Promise<void> {
    this.runs.set(run.id, structuredClone(run));
  }

  async deleteRun(id: string): Promise<void> {
    this.runs.delete(id);
    for (const [key, p] of this.pokemon) if (p.runId === id) this.pokemon.delete(key);
    for (const [key, e] of this.encounters) if (e.runId === id) this.encounters.delete(key);
    for (const [key, b] of this.bosses) if (b.runId === id) this.bosses.delete(key);
    await this.removePartner(id);
    for (const team of await this.teams.listTeams()) if (team.runId === id) await this.teams.deleteTeam(team.id);
  }

  async listPokemon(runId: string): Promise<RunPokemon[]> {
    return [...this.pokemon.values()]
      .filter((p) => p.runId === runId)
      .sort((a, b) => a.caughtAt - b.caughtAt)
      .map((p) => structuredClone(p));
  }

  async savePokemon(pokemon: RunPokemon): Promise<void> {
    this.requireRun(pokemon.runId);
    // same checks as the table: a party slot only in the party, and one pokemon per slot
    if ((pokemon.status === 'party') !== (pokemon.partySlot !== null)) {
      throw new Error('a pokemon has a party slot only while in the party');
    }
    const taken = [...this.pokemon.values()].some(
      (p) => p.runId === pokemon.runId && p.id !== pokemon.id && p.partySlot !== null && p.partySlot === pokemon.partySlot,
    );
    if (taken) throw new Error(`party slot ${pokemon.partySlot} is already taken`);
    this.pokemon.set(pokemon.id, structuredClone(pokemon));
  }

  async deletePokemon(id: string): Promise<void> {
    this.pokemon.delete(id);
    for (const e of this.encounters.values()) if (e.runPokemonId === id) e.runPokemonId = null;
  }

  async listEncounters(runId: string): Promise<RunEncounter[]> {
    return [...this.encounters.values()].filter((e) => e.runId === runId).map((e) => ({ ...e }));
  }

  async saveEncounter(encounter: RunEncounter): Promise<void> {
    this.requireRun(encounter.runId);
    this.encounters.set(`${encounter.runId}\n${encounter.area}`, { ...encounter });
  }

  async deleteEncounter(runId: string, area: string): Promise<void> {
    this.encounters.delete(`${runId}\n${area}`);
  }

  async listBosses(runId: string): Promise<RunBoss[]> {
    return [...this.bosses.values()].filter((b) => b.runId === runId).map((b) => ({ ...b }));
  }

  async setBossBeaten(runId: string, bossId: string, beatenAt: number | null): Promise<void> {
    const key = `${runId}\n${bossId}`;
    if (beatenAt === null) {
      this.bosses.delete(key);
      return;
    }
    this.requireRun(runId);
    this.bosses.set(key, { runId, bossId, beatenAt });
  }

  async getPartner(runId: string): Promise<RunPartner | null> {
    const partner = this.partners.get(runId);
    return partner ? structuredClone(partner) : null;
  }

  async savePartner(partner: RunPartner): Promise<void> {
    this.requireRun(partner.runId);
    this.partners.set(partner.runId, structuredClone(partner));
  }

  async removePartner(runId: string): Promise<void> {
    this.partners.delete(runId);
    this.links.delete(runId);
  }

  async listLinks(runId: string): Promise<AreaLink[]> {
    return (this.links.get(runId) ?? []).map((l) => ({ ...l }));
  }

  async saveLink(runId: string, link: AreaLink): Promise<void> {
    this.requireRun(runId);
    this.links.set(runId, [...(this.links.get(runId) ?? []).filter((l) => l.myArea !== link.myArea), { ...link }]);
  }

  async deleteLink(runId: string, myArea: string): Promise<void> {
    this.links.set(runId, (this.links.get(runId) ?? []).filter((l) => l.myArea !== myArea));
  }

  // same as the sql foreign key
  private requireRun(id: string): void {
    if (!this.runs.has(id)) throw new Error(`run ${id} does not exist`);
  }
}
