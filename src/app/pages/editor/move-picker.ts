import { AfterViewInit, ChangeDetectionStrategy, Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TYPES } from '../../core/dex';
import { toID } from '../../core/names';
import { MoveOption } from '../../services/showdown.service';
import { TypeChip } from '../../shared/type-chip/type-chip';

type MoveSort = 'level' | 'power' | 'name';
type MethodFilter = '' | 'Lv' | 'TM' | 'Tutor' | 'Egg' | 'Event';

// move list in a modal dialog: what the pokemon can learn, with how it learns it
@Component({
  selector: 'app-move-picker',
  imports: [FormsModule, TypeChip],
  templateUrl: './move-picker.html',
  styleUrl: './move-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MovePicker implements AfterViewInit {
  readonly moves = input.required<MoveOption[]>();
  readonly current = input<string | null>(null); // the move in this slot
  readonly taken = input<string[]>([]); // moves in the other slots, can't be picked twice
  readonly note = input<string | null>(null);

  readonly picked = output<string | null>(); // null clears the slot
  readonly closed = output<void>();

  protected readonly types = TYPES;
  protected readonly query = signal('');
  protected readonly type = signal('');
  protected readonly category = signal('');
  protected readonly method = signal<MethodFilter>('');
  protected readonly sort = signal<MoveSort>('level');

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly takenIds = computed(() => new Set(this.taken().map(toID)));

  protected readonly results = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.moves().filter(
      (m) =>
        (!q || m.name.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q)) &&
        (!this.type() || m.type === this.type()) &&
        (!this.category() || m.category === this.category()) &&
        (!this.method() || m.learned.some((l) => (this.method() === 'TM' ? /^(TM|HM|TR)/.test(l) : l.startsWith(this.method())))),
    );
    const byName = (a: MoveOption, b: MoveOption) => a.name.localeCompare(b.name);
    const compare: Record<MoveSort, (a: MoveOption, b: MoveOption) => number> = {
      // level-up moves in level order first, then everything else by name
      level: (a, b) => (a.level ?? 999) - (b.level ?? 999) || byName(a, b),
      power: (a, b) => b.power - a.power || byName(a, b),
      name: byName,
    };
    return list.sort(compare[this.sort()]);
  });

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  protected isTaken(move: MoveOption): boolean {
    return this.takenIds().has(move.id);
  }

  protected pick(name: string | null): void {
    this.picked.emit(name);
  }

  // tells the parent straight away; the dialog's own close event can arrive late
  protected close(): void {
    this.dialog().nativeElement.close();
    this.closed.emit();
  }
}
