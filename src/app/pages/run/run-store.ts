import { computed, inject, Injectable, signal } from '@angular/core';
import { Run, RunEncounter, RunPokemon, RunRules, Team } from '../../core/models';
import { currentForm } from '../../core/nuzlocke';
import { buildSnapshot, decodeShareCode, encodeShareCode } from '../../core/share-code';
import { AreaLink, pairRuns, partnerUpdate, RunPartner, SoulPair } from '../../core/soul-link';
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
  readonly partner = signal<RunPartner | null>(null); // soul link partner's last code
  readonly links = signal<AreaLink[]>([]);
  // catches as they are now: party members evolved or levelled on the team show that way
  readonly current = computed(() => this.caught().map((p) => currentForm(p, this.party())));

  async load(runId: string): Promise<void> {
    const [encounters, caught, teams, partner, links] = await Promise.all([
      this.runs.listEncounters(runId), this.runs.listPokemon(runId), this.teams.listTeams(),
      this.runs.getPartner(runId), this.runs.listLinks(runId),
    ]);
    this.encounters.set(encounters);
    this.caught.set(caught);
    this.partner.set(partner);
    this.links.set(links);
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

  // ---------- soul link ----------

  // both runs' pairs; empty without a partner. reads signals, so a computed calling it follows every change
  pairsFor(rules: RunRules): SoulPair[] {
    const partner = this.partner();
    if (!rules.soulLink || !partner) return [];
    return pairRuns({ pokemon: this.current(), encounters: this.encounters() }, partner.snapshot, this.links(), rules);
  }

  // why soul link stops a catch joining the party: its pair is dead or broken. null when it can join
  soulLinkBlock(rules: RunRules, pokemonId: string): string | null {
    const pair = this.pairsFor(rules).find((p) => p.mine?.id === pokemonId);
    return pair && (pair.state === 'dead' || pair.state === 'broken') ? pair.reason : null;
  }

  // your run as a share code for your partner
  async shareCode(run: Run, trainer: string): Promise<string> {
    const bosses = await this.runs.listBosses(run.id);
    return encodeShareCode(buildSnapshot(run, this.current(), this.encounters(), bosses, trainer, Date.now()));
  }

  // reads a partner's code. it only ever replaces their snapshot, never your own run. a code from a different
  // run than the linked one needs `switchPartner`, so the page can ask first
  async importCode(runId: string, text: string, knownSpecies: (name: string) => boolean, switchPartner = false):
    Promise<{ ok: boolean; ask?: boolean; message: string }> {
    const result = await decodeShareCode(text, knownSpecies);
    if (!result.snapshot) return { ok: false, message: result.error };
    const code = result.snapshot;
    const kind = partnerUpdate(this.partner(), code, runId);
    if (kind === 'own') return { ok: false, message: "That's your own code. Paste your partner's code instead." };
    if (kind === 'older') return { ok: false, message: `This code is older than the one you already have from ${code.trainer}, so nothing changed.` };
    if (kind === 'switch' && !switchPartner) {
      return { ok: false, ask: true, message: `This code is from a different run (${code.trainer}). Replace your current partner with it?` };
    }
    if (kind === 'switch') await this.removePartner(runId); // a new partner's area links don't carry over
    const partner: RunPartner = { runId, partnerRunId: code.runId, trainer: code.trainer, snapshot: code, changedAt: code.sentAt, importedAt: Date.now() };
    await this.runs.savePartner(partner);
    this.partner.set(partner);
    return { ok: true, message: kind === 'newer' ? `Updated ${code.trainer}'s run.` : `Linked with ${code.trainer}'s run.` };
  }

  async removePartner(runId: string): Promise<void> {
    await this.runs.removePartner(runId);
    this.partner.set(null);
    this.links.set([]);
  }

  async saveLink(runId: string, link: AreaLink): Promise<void> {
    await this.runs.saveLink(runId, link);
    this.links.update((list) => [...list.filter((l) => l.myArea !== link.myArea), link]);
  }

  async deleteLink(runId: string, myArea: string): Promise<void> {
    await this.runs.deleteLink(runId, myArea);
    this.links.update((list) => list.filter((l) => l.myArea !== myArea));
  }

  // a party move changes the catch and the party team together. if either save fails, call load to show what's saved
  async move(pokemon: RunPokemon, team: Team): Promise<void> {
    const saved = { ...team, updatedAt: Date.now() };
    await this.teams.saveTeam(saved);
    this.party.set(saved);
    await this.savePokemon(pokemon);
  }
}
