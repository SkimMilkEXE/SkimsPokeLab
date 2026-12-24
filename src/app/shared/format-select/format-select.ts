import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, model, signal } from '@angular/core';
import { FormatOption, ShowdownService } from '../../services/showdown.service';

const UNKNOWN = 'unknown';

// showdown's formats as two short dropdowns: generation, then a format in it. put it inside a <label> for its name.
// an id showdown doesn't know (a typo or a retired format) stays selectable so it isn't lost
@Component({
  selector: 'app-format-select',
  // the generation dropdown fits its text; the second one takes the rest and can shrink
  styles: ':host { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.5rem; } select { width: 100%; }',
  template: `
    @if (!formats()) {
      <select disabled aria-label="Format" style="grid-column: 1 / -1">
        <option>{{ failed() ? 'Formats could not be loaded' : 'Loading formats…' }}</option>
      </select>
    } @else {
      <select #genSelect aria-label="Generation" (change)="pickGroup(genSelect.value)">
        <option value="" [selected]="!group()">No format</option>
        @for (g of groups(); track g.key) {
          <option [value]="g.key" [selected]="g.key === group()">{{ g.label }}</option>
        }
      </select>
      <select #formatSelect aria-label="Format" [disabled]="!options().length" (change)="value.set(formatSelect.value)">
        <option value="" [selected]="!value()">Format</option>
        @for (f of options(); track f.id) {
          <option [value]="f.id" [selected]="f.id === value()">{{ f.short }}</option>
        }
      </select>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormatSelect {
  readonly value = model(''); // a showdown format id, '' for none

  protected readonly formats = signal<FormatOption[] | null>(null);
  protected readonly failed = signal(false);

  private readonly unknown = computed(() => !!this.value() && !!this.formats() && !this.formats()!.some((f) => f.id === this.value()));

  // newest generation first; option text drops the "[Gen 9] " the group already says
  protected readonly groups = computed(() => {
    const byGen = new Map<number, { id: string; short: string }[]>();
    for (const f of this.formats() ?? []) {
      byGen.set(f.gen, [...(byGen.get(f.gen) ?? []), { id: f.id, short: f.name.replace(/^\[Gen \d+\] /, '') }]);
    }
    const groups = [...byGen].sort(([a], [b]) => b - a).map(([gen, formats]) => ({ key: String(gen), label: `Generation ${gen}`, formats }));
    return this.unknown() ? [...groups, { key: UNKNOWN, label: 'Not in Showdown', formats: [{ id: this.value(), short: this.value() }] }] : groups;
  });

  // follows the chosen format's generation, but keeps one picked by hand while no format is chosen yet
  protected readonly group = linkedSignal<string, string>({
    source: this.value,
    computation: (id, previous) => this.groups().find((g) => g.formats.some((f) => f.id === id))?.key ?? previous?.value ?? '',
  });

  protected readonly options = computed(() => this.groups().find((g) => g.key === this.group())?.formats ?? []);

  constructor() {
    inject(ShowdownService)
      .formats()
      .then((formats) => this.formats.set(formats))
      .catch((err) => {
        console.error(err);
        this.failed.set(true);
      });
  }

  protected pickGroup(key: string): void {
    this.group.set(key);
    if (!key) this.value.set(''); // "No format"
    else if (!this.options().some((f) => f.id === this.value())) this.value.set('');
  }
}
