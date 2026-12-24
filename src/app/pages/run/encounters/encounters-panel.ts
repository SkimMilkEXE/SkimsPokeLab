import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { EncounterOutcome, Run, RunEncounter, RunPokemon } from '../../../core/models';
import { checkEncounter, RunArea } from '../../../core/nuzlocke';
import { toID } from '../../../core/names';
import { RunStore } from '../run-store';
import { RunService } from '../../../services/run.service';
import { Icon } from '../../../shared/icon/icon';
import { Sprite } from '../../../shared/sprite/sprite';

interface FoundOption {
  species: string; // showdown name
  name: string;
  sprite: number | null;
  minLevel: number;
  maxLevel: number;
}

const OUTCOME_LABELS: Record<EncounterOutcome, string> = {
  caught: 'Caught', failed: 'Failed to catch', fled: 'Fled', skipped: 'Skipped', dupe: 'Dupe, try again',
};

// the run's areas in order: log what you found in each, checked against the run's clauses (milestone 8)
@Component({
  selector: 'app-encounters-panel',
  imports: [Icon, Sprite],
  templateUrl: './encounters-panel.html',
  styleUrl: './encounters-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EncountersPanel {
  readonly run = input.required<Run>();

  private readonly store = inject(RunStore);
  private readonly runService = inject(RunService);
  protected readonly outcomeLabels = OUTCOME_LABELS;
  protected readonly round = Math.round;
  protected readonly Infinity = Infinity;

  // keyed by game only, so saving the run's status doesn't reload every area
  protected readonly data = resource({
    params: () => this.run().game,
    loader: ({ params: game }) => this.runService.nuzlocke(game),
  });

  protected readonly encounters = this.store.encounters;
  protected readonly caught = this.store.caught;

  // soul link: what your partner found in each area, by area id (manual links aren't followed here)
  protected readonly partnerFinds = computed(() => {
    const partner = this.store.partner();
    if (!this.run().rules.soulLink || !partner) return new Map<string, string>();
    const name = new Map(partner.snapshot.pokemon.map((p) => [p.id, p.nickname || p.species]));
    return new Map(partner.snapshot.encounters.filter((e) => e.outcome !== 'dupe').map((e) => [toID(e.area), e.pokemonId ? name.get(e.pokemonId) ?? 'caught' : 'nothing']));
  });
  protected readonly partnerName = computed(() => this.store.partner()?.trainer ?? '');
  protected readonly toID = toID;
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  // the area being logged and its form
  protected readonly open = signal<RunArea | null>(null);
  protected readonly picked = signal('');
  protected readonly shiny = signal(false);
  protected readonly nickname = signal('');
  protected readonly level = signal(1);

  protected readonly rows = computed(() => {
    const found = this.data.hasValue() ? this.data.value() : null;
    const byArea = new Map(this.encounters().map((e) => [e.area, e]));
    return (found?.areas ?? []).map((area) => ({
      area,
      encounter: byArea.get(area.name) ?? null,
      catches: this.store.current().filter((p) => p.area === area.name), // as they are now, evolved or levelled
    }));
  });

  protected readonly logged = computed(() => this.encounters().filter((e) => e.outcome !== 'dupe').length);

  // who can be found in the open area, one line per pokemon with its level range
  protected readonly options = computed((): FoundOption[] => {
    const area = this.open();
    const found = this.data.hasValue() ? this.data.value() : null;
    if (!area || !found) return [];
    const bySpecies = new Map<string, FoundOption>();
    for (const row of area.rows) {
      const p = found.byId.get(row.pokemon);
      if (!p?.showdown) continue;
      const seen = bySpecies.get(p.showdown);
      bySpecies.set(p.showdown, {
        species: p.showdown, name: p.name, sprite: p.sprite,
        minLevel: Math.min(seen?.minLevel ?? row.minLevel, row.minLevel),
        maxLevel: Math.max(seen?.maxLevel ?? row.maxLevel, row.maxLevel),
      });
    }
    return [...bySpecies.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly pickedOption = computed(() => this.options().find((o) => o.species === this.picked()) ?? null);

  protected readonly verdict = computed(() => {
    const area = this.open();
    const found = this.data.hasValue() ? this.data.value() : null;
    if (!area || !found || !this.picked()) return null;
    return checkEncounter({
      rules: this.run().rules, area: area.name, species: this.picked(), shiny: this.shiny(),
      encounters: this.encounters(), caught: this.caught(), family: found.family,
    });
  });

  protected startLog(area: RunArea): void {
    this.open.set(this.open()?.name === area.name ? null : area);
    this.picked.set('');
    this.shiny.set(false);
    this.nickname.set('');
    this.level.set(area.minLevel || this.level()); // 0: the source has no levels, keep what was typed last
    this.error.set(null);
  }

  protected pick(species: string): void {
    this.picked.set(species);
    this.level.set(this.options().find((o) => o.species === species)?.minLevel || this.level());
  }

  protected async catchIt(): Promise<void> {
    const area = this.open();
    const verdict = this.verdict();
    if (!area || !verdict || (verdict.kind !== 'open' && verdict.kind !== 'shiny')) return;
    const caught: RunPokemon = {
      id: crypto.randomUUID(), runId: this.run().id, species: this.picked(), nickname: this.nickname().trim() || null,
      level: Math.min(100, Math.max(1, Math.round(this.level()) || 1)), area: area.name, shiny: this.shiny(),
      status: 'box', partySlot: null, diedAt: null, diedTo: null, set: null, caughtAt: Date.now(),
    };
    await this.save(async () => {
      await this.store.savePokemon(caught);
      // a shiny caught under the shiny clause doesn't use up the area
      if (verdict.kind === 'open') await this.saveEncounter(area, 'caught', caught.id);
    });
  }

  protected async logOutcome(outcome: Exclude<EncounterOutcome, 'caught'>): Promise<void> {
    const area = this.open();
    if (!area) return;
    await this.save(() => this.saveEncounter(area, outcome, null));
  }

  // undoes an area's encounter, and its catch if it was one
  protected async clear(encounter: RunEncounter): Promise<void> {
    const catchId = encounter.runPokemonId;
    if (this.caught().some((p) => p.id === catchId && p.status === 'party')) {
      this.error.set('That Pokémon is in your party. Box it first, then clear the encounter.');
      return;
    }
    const label = catchId ? 'Clear this encounter and delete the Pokémon caught there?' : 'Clear this encounter?';
    if (!confirm(label)) return;
    await this.save(async () => {
      await this.store.deleteEncounter(encounter);
      if (catchId) await this.store.deletePokemon(catchId);
    }, false);
  }

  private async saveEncounter(area: RunArea, outcome: EncounterOutcome, runPokemonId: string | null): Promise<void> {
    const encounter: RunEncounter = { runId: this.run().id, area: area.name, species: this.picked() || null, outcome, runPokemonId };
    await this.store.saveEncounter(encounter);
  }

  private async save(work: () => Promise<void>, close = true): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await work();
      if (close) this.open.set(null);
    } catch (err) {
      console.error(err);
      this.error.set("That couldn't be saved. The list shows what's saved.");
    } finally {
      this.saving.set(false);
    }
  }
}
