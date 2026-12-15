import { AfterViewInit, ChangeDetectionStrategy, Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { baseStatTotal, DexPokemon, DexSort, filterDex, FormFilter, sortDex, TYPES } from '../../core/dex';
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
export class DexPicker implements AfterViewInit {
  readonly pokemon = input.required<DexPokemon[]>();
  readonly allowed = input<((p: DexPokemon) => boolean) | null>(null); // e.g. only what's in the run's game
  readonly heading = input('Choose a Pokémon');
  readonly limitNote = input<string | null>(null);

  readonly picked = output<DexPokemon>();
  readonly closed = output<void>();

  protected readonly types = TYPES;
  protected readonly bst = baseStatTotal;

  protected readonly query = signal('');
  protected readonly type = signal('');
  protected readonly generation = signal<number | null>(null);
  protected readonly forms = signal<FormFilter>('all');
  protected readonly sort = signal<DexSort>('number');

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  // only entries with a showdown name can be stored on a team
  private readonly pickable = computed(() => {
    const allowed = this.allowed();
    return this.pokemon().filter((p) => p.showdown !== null && (!allowed || allowed(p)));
  });

  protected readonly generations = computed(() => [...new Set(this.pickable().map((p) => p.generation))].sort((a, b) => a - b));

  protected readonly results = computed(() =>
    sortDex(
      filterDex(this.pickable(), { query: this.query(), type: this.type(), generation: this.generation(), forms: this.forms() }),
      this.sort(),
    ),
  );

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
