import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { isTauri } from '@tauri-apps/api/core';
import { UsageShare } from '../../core/usage';
import { UsageRepository, UsageResult } from '../../data/usage-repository';
import { SettingsService } from '../../services/settings.service';
import { ShowdownService } from '../../services/showdown.service';
import { StatsUpdateService } from '../../services/stats-update.service';

interface Row {
  label: string;
  pct: number;
}

// smogon usage for one pokemon in the team's format, from the newest saved month
@Component({
  selector: 'app-usage-panel',
  templateUrl: './usage-panel.html',
  styleUrl: './usage-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsagePanel {
  private readonly repo = inject(UsageRepository);
  private readonly showdown = inject(ShowdownService);
  private readonly settings = inject(SettingsService);
  protected readonly updates = inject(StatsUpdateService);

  readonly format = input.required<string>();
  readonly species = input.required<string>();
  readonly gen = input.required<number>();

  protected readonly desktop = isTauri();
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly result = signal<UsageResult | null>(null);
  protected readonly month = signal<string | null>(null); // newest month saved for the format, even if this pokemon isn't in it
  private readonly names = signal<{ move: Row[]; item: Row[]; ability: Row[] } | null>(null);
  private run = 0;

  // share lists in display order; tera types only exist in gen 9
  protected readonly sections = computed(() => [
    { title: 'Moves', rows: this.moves() },
    { title: 'Items', rows: this.items() },
    { title: 'Abilities', rows: this.abilities() },
    ...(this.gen() === 9 ? [{ title: 'Tera types', rows: this.tera() }] : []),
    { title: 'Spreads', rows: this.spreads() },
  ]);

  protected readonly smallSample = computed(() => (this.result()?.usage.rawCount ?? Infinity) < this.settings.value().minBattles);
  protected readonly moves = computed(() => this.names()?.move ?? []);
  protected readonly items = computed(() => this.names()?.item ?? []);
  protected readonly abilities = computed(() => this.names()?.ability ?? []);
  protected readonly tera = computed(() => (this.result()?.usage.tera ?? []).slice(0, 5)
    .map((t) => ({ label: t.value.charAt(0).toUpperCase() + t.value.slice(1), pct: t.pct })));
  protected readonly spreads = computed(() => (this.result()?.usage.spreads ?? []).slice(0, 5).map((s) => ({ label: spreadLabel(s.value), pct: s.pct })));

  constructor() {
    effect(() => {
      const [format, species, gen] = [this.format(), this.species(), this.gen()];
      this.updates.imported(); // reload when a new month arrives
      untracked(() => this.load(format, species, gen));
    });
  }

  private async load(format: string, species: string, gen: number): Promise<void> {
    const run = ++this.run;
    try {
      const [source, result, lookup] = await Promise.all([
        this.repo.latestSource(format), this.repo.pokemon(format, species), this.showdown.usageNames(gen),
      ]);
      if (run !== this.run) return; // a newer load took over
      // smogon stores ids ("heavydutyboots"); showdown turns them back into names
      const named = (list: UsageShare[], name: (id: string) => string | null): Row[] =>
        list.slice(0, 8).map((s) => ({ label: name(s.value) ?? s.value, pct: s.pct }));
      const usage = result?.usage;
      this.month.set(source?.month ?? null);
      this.result.set(result);
      this.names.set(usage ? { move: named(usage.moves, lookup.move), item: named(usage.items, lookup.item), ability: named(usage.abilities, lookup.ability) } : null);
      this.state.set('ready');
    } catch (err) {
      console.error(err);
      if (run === this.run) this.state.set('failed');
    }
  }
}

// "Jolly:0/252/0/0/4/252" -> "Jolly 252 Atk / 4 SpD / 252 Spe"
function spreadLabel(spread: string): string {
  const [nature, evs = ''] = spread.split(':');
  const labels = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
  const parts = evs.split('/').map((v, i) => (Number(v) ? `${v} ${labels[i]}` : '')).filter(Boolean);
  return `${nature} ${parts.join(' / ')}`.trim();
}
