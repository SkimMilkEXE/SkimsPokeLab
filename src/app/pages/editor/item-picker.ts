import { AfterViewInit, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { itemSections } from '../../core/items';
import { UsageSource } from '../../core/usage';
import { UsageRepository } from '../../data/usage-repository';
import { ItemOption } from '../../services/showdown.service';

// held item list in a modal dialog, grouped like showdown's: made for this pokemon, common in usage stats, popular, all
@Component({
  selector: 'app-item-picker',
  imports: [FormsModule],
  templateUrl: './item-picker.html',
  styleUrl: './move-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemPicker implements OnInit, AfterViewInit {
  private readonly usageRepo = inject(UsageRepository);

  readonly items = input.required<ItemOption[]>();
  readonly current = input<string | null>(null);
  readonly species = input.required<string>();
  readonly format = input<string | null>(null); // competitive only: ranks items by usage

  readonly picked = output<string | null>(); // null removes the item
  readonly closed = output<void>();

  protected readonly query = signal('');
  private readonly usage = signal(new Map<string, number>());
  protected readonly source = signal<UsageSource | null>(null);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly sections = computed(() => itemSections(this.items(), this.usage(), this.query(), this.species()));
  protected readonly count = computed(() => this.sections().reduce((n, s) => n + s.items.length, 0));

  async ngOnInit(): Promise<void> {
    const format = this.format();
    if (!format) return;
    try {
      const found = await this.usageRepo.pokemon(format, this.species());
      if (!found) return;
      this.usage.set(new Map(found.usage.items.map((i) => [i.value, i.pct])));
      this.source.set(found.source);
    } catch (err) {
      console.error(err); // the list still works without usage
    }
  }

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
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
