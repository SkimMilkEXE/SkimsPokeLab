import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { multiplierLabel } from '../../core/analysis';
import { allTypings, bestHit, Bucket, bucketCounts, bucketOf, COVERAGE_RULES, introducedIn, suggestTypes, walls } from '../../core/coverage';
import { DexPokemon } from '../../core/dex';
import { LATEST_GEN } from '../../core/team-list';
import { orderedTypes } from '../../core/type-explorer';
import { TeamRepository } from '../../data/team-repository';
import { GameDataService } from '../../services/game-data.service';
import { ShowdownService } from '../../services/showdown.service';
import { Icon } from '../../shared/icon/icon';
import { Sprite } from '../../shared/sprite/sprite';
import { TypeChip } from '../../shared/type-chip/type-chip';

type WallMon = DexPokemon & { bst: number };

const SHOWN_WALLS = 24;
const BUCKETS: { key: Bucket; label: string }[] = [
  { key: 'super', label: 'Super effective' },
  { key: 'neutral', label: 'Neutral' },
  { key: 'resisted', label: 'Resisted' },
  { key: 'immune', label: 'No effect' },
];

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// tools > coverage calc: how well a set of attacking move types hits every single and dual type, the type that
// would help most, and the real pokemon that wall the set. works without a team, or from a team's moves
@Component({
  selector: 'app-coverage-page',
  imports: [Icon, Sprite, TypeChip],
  templateUrl: './coverage-page.html',
  styleUrl: './coverage-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoveragePage {
  private readonly showdown = inject(ShowdownService);
  private readonly gameData = inject(GameDataService);
  private readonly teamRepo = inject(TeamRepository);

  protected readonly gens = Array.from({ length: LATEST_GEN }, (_, i) => LATEST_GEN - i);
  protected readonly gen = signal(LATEST_GEN);
  protected readonly buckets = BUCKETS;
  protected readonly slots = COVERAGE_RULES.moveSlots;
  protected readonly label = multiplierLabel;
  protected readonly cap = cap;

  protected readonly chart = resource({ params: () => this.gen(), loader: ({ params }) => this.showdown.typeChart(params) });
  protected readonly types = computed(() => (this.chart.hasValue() ? orderedTypes(this.chart.value()) : []));
  private readonly pokemon = resource({ loader: () => this.gameData.getPokemon() });
  protected readonly teams = resource({ loader: () => this.teamRepo.listTeams() });

  // rock + ground ("edgequake") to start, a classic pair with famous walls
  private readonly picked = signal<string[]>(['rock', 'ground']);
  protected readonly attacks = computed(() => this.picked().filter((t) => this.types().includes(t))); // drops fairy before gen 6
  protected readonly teamNote = signal<string | null>(null);
  protected readonly showAllWalls = signal(false);

  private readonly hits = computed(() => {
    const chart = this.chart.value();
    return chart ? allTypings(chart).map((t) => bestHit(chart, this.attacks(), t, null, this.gen())) : [];
  });
  protected readonly counts = computed(() => bucketCounts(this.hits()));
  protected readonly total = computed(() => this.hits().length);
  protected readonly singles = computed(() => this.hits().filter((h) => h.types.length === 1));
  protected readonly gaps = computed(() =>
    this.hits().filter((h) => h.types.length === 2 && h.multiplier < 1).sort((a, b) => a.multiplier - b.multiplier));
  protected readonly suggestions = computed(() =>
    this.chart.hasValue() && this.attacks().length ? suggestTypes(this.chart.value(), this.attacks(), this.gen()) : []);

  // pokemon that exist in this generation; megas and other battle-only forms are left out
  private readonly pool = computed<WallMon[]>(() => (this.pokemon.value() ?? [])
    .filter((p) => !p.battleOnly && introducedIn(p) <= this.gen())
    .map((p) => ({ ...p, bst: Object.values(p.stats).reduce((a, b) => a + b, 0) })));
  protected readonly walls = computed(() =>
    this.chart.hasValue() ? walls(this.chart.value(), this.attacks(), this.pool(), this.gen()) : []);
  protected readonly shownWalls = computed(() => (this.showAllWalls() ? this.walls() : this.walls().slice(0, SHOWN_WALLS)));

  protected readonly bucketOf = bucketOf;

  protected percent(n: number): number {
    return this.total() ? Math.round((n / this.total()) * 100) : 0;
  }

  protected toggle(type: string): void {
    this.teamNote.set(null);
    this.picked.update((list) => (list.includes(type) ? list.filter((t) => t !== type) : [...list, type]));
  }

  protected clear(): void {
    this.teamNote.set(null);
    this.picked.set([]);
  }

  protected setGen(value: string): void {
    this.gen.set(Number(value));
  }

  // the damaging move types of a saved team, in this generation's typing
  protected async useTeam(id: string): Promise<void> {
    const team = this.teams.value()?.find((t) => t.id === id);
    if (!team) return;
    try {
      const moves = team.members.flatMap((m) => m.moves);
      const info = await this.showdown.moveInfo(moves, this.gen());
      const damaging = moves.filter((m) => info.get(m) && info.get(m)?.category !== 'Status');
      const types = [...new Set(damaging.map((m) => info.get(m)?.type ?? ''))].filter(Boolean);
      this.picked.set(types);
      this.teamNote.set(damaging.length
        ? `From ${team.name}: ${damaging.length} damaging ${damaging.length === 1 ? 'move' : 'moves'}, ${types.length} ${types.length === 1 ? 'type' : 'types'}.`
        : `${team.name} has no damaging moves picked yet.`);
    } catch (err) {
      console.error(err);
      this.teamNote.set("That team's moves could not be read.");
    }
  }

  protected typingName(types: string[]): string {
    return types.map(cap).join('/');
  }
}
