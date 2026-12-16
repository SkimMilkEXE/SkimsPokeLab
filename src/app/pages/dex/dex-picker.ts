import { AfterViewInit, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { baseStatTotal, DexPokemon, DexSort, filterDex, FormFilter, sortDex, TYPES } from '../../core/dex';
import { ExclusiveMark } from '../../core/encounters';
import { toID } from '../../core/names';
import { UsageSource } from '../../core/usage';
import { UsageRepository } from '../../data/usage-repository';
import { RunService } from '../../services/run.service';
import { ShowdownService } from '../../services/showdown.service';
import { Sprite } from '../../shared/sprite/sprite';
import { TypeChip } from '../../shared/type-chip/type-chip';

// pokedex in a modal dialog: search, filter and sort, then pick one pokemon
@Component({
  selector: 'app-dex-picker',
  imports: [FormsModule, Sprite, TypeChip],
  templateUrl: './dex-picker.html',
  styleUrl: './dex-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DexPicker implements OnInit, AfterViewInit {
  private readonly showdown = inject(ShowdownService);
  private readonly usageRepo = inject(UsageRepository);
  private readonly run = inject(RunService);

  readonly pokemon = input.required<DexPokemon[]>();
  readonly allowed = input<((p: DexPokemon) => boolean) | null>(null); // e.g. only what's in the run's game
  readonly heading = input('Choose a Pokémon');
  readonly limitNote = input<string | null>(null);
  readonly format = input<string | null>(null); // competitive: show each pokemon's tier and usage in it
  readonly game = input<string | null>(null); // playthrough: mark version exclusives

  readonly picked = output<DexPokemon>();
  readonly closed = output<void>();

  protected readonly types = TYPES;
  protected readonly bst = baseStatTotal;

  protected readonly query = signal('');
  protected readonly type = signal('');
  protected readonly generation = signal<number | null>(null);
  protected readonly forms = signal<FormFilter>('all');
  protected readonly sort = signal<DexSort | 'usage'>('number');

  // keyed by showdown id; empty until loaded, and for formats without tiers or saved stats
  private readonly tiers = signal(new Map<string, string>());
  private readonly usage = signal(new Map<string, number>());
  protected readonly usageSource = signal<UsageSource | null>(null);
  private readonly legal = signal<Set<string> | null>(null); // showdown names the format allows; null = not checked
  protected readonly legalOnly = signal(true);
  protected readonly canFilterLegal = computed(() => this.legal() !== null);
  private readonly exclusive = signal<((p: DexPokemon) => ExclusiveMark | null) | null>(null);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  // only entries with a showdown name can be stored on a team
  private readonly pickable = computed(() => {
    const allowed = this.allowed();
    return this.pokemon().filter((p) => p.showdown !== null && (!allowed || allowed(p)));
  });

  protected readonly generations = computed(() => [...new Set(this.pickable().map((p) => p.generation))].sort((a, b) => a - b));

  protected readonly results = computed(() => {
    const sort = this.sort();
    const legal = this.legalOnly() ? this.legal() : null;
    const pool = legal ? this.pickable().filter((p) => legal.has(p.showdown ?? '')) : this.pickable();
    const found = filterDex(pool, { query: this.query(), type: this.type(), generation: this.generation(), forms: this.forms() });
    if (sort !== 'usage') return sortDex(found, sort);
    // most used first, then everything else in dex order
    const usage = this.usage();
    return sortDex(found, 'number').sort((a, b) => (usage.get(this.id(b)) ?? -1) - (usage.get(this.id(a)) ?? -1));
  });

  async ngOnInit(): Promise<void> {
    const game = this.game();
    if (game) {
      // marks are extra; the pokedex works without them
      this.run.exclusives(game).then((marks) => this.exclusive.set(marks)).catch((err) => console.error(err));
    }
    const format = this.format();
    if (!format) return;
    try {
      const [tiers, ranking, legal] = await Promise.all([
        this.showdown.tiers(format), this.usageRepo.ranking(format),
        this.showdown.legalSpecies(format, this.pickable().map((p) => p.showdown ?? '')),
      ]);
      if (tiers) this.tiers.set(tiers);
      if (legal) this.legal.set(new Set(legal.map((l) => l.name)));
      if (ranking) {
        this.usage.set(ranking.usage);
        this.usageSource.set(ranking.source);
      }
    } catch (err) {
      console.error(err); // the pokedex still works without them
    }
  }

  private id(p: DexPokemon): string {
    return toID(p.showdown ?? '');
  }

  protected exclusiveOf(p: DexPokemon): ExclusiveMark | null {
    return this.exclusive()?.(p) ?? null;
  }

  protected tierOf(p: DexPokemon): string | null {
    return this.tiers().get(this.id(p)) ?? null;
  }

  protected usageOf(p: DexPokemon): number | null {
    return this.usage().get(this.id(p)) ?? null;
  }

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  protected pick(p: DexPokemon): void {
    this.picked.emit(p);
  }

  // tells the parent straight away. the dialog's own close event can arrive late (it waits for a rendered frame),
  // so the close button and escape both come here and that event is only a fallback
  protected close(): void {
    this.dialog().nativeElement.close();
    this.closed.emit();
  }

  protected setGeneration(value: string): void {
    this.generation.set(value ? Number(value) : null);
  }
}
