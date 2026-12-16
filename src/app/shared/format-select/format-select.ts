import { ChangeDetectionStrategy, Component, computed, inject, model, signal } from '@angular/core';
import { FormatOption, ShowdownService } from '../../services/showdown.service';

// showdown's formats as a dropdown, grouped by generation. put it inside a <label> for its name.
// an id showdown doesn't know (a typo or a retired format) stays selectable so it isn't lost
@Component({
  selector: 'app-format-select',
  styles: ':host { display: inline-block; } select { width: 100%; }', // the page sets the width
  template: `
    <select #select [disabled]="!formats()" (change)="value.set(select.value)">
      @if (!formats()) {
        <option>{{ failed() ? 'Formats could not be loaded' : 'Loading formats…' }}</option>
      } @else {
        <option value="" [selected]="!value()">No format</option>
        @if (unknown()) {
          <option [value]="value()" selected>{{ value() }} (not in Showdown)</option>
        }
        @for (group of groups(); track group.gen) {
          <optgroup [label]="'Generation ' + group.gen">
            @for (f of group.formats; track f.id) {
              <option [value]="f.id" [selected]="f.id === value()">{{ f.short }}</option>
            }
          </optgroup>
        }
      }
    </select>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormatSelect {
  readonly value = model(''); // a showdown format id, '' for none

  protected readonly formats = signal<FormatOption[] | null>(null);
  protected readonly failed = signal(false);

  protected readonly unknown = computed(() => !!this.value() && !this.formats()?.some((f) => f.id === this.value()));

  // newest generation first; option text drops the "[Gen 9] " the group already says
  protected readonly groups = computed(() => {
    const byGen = new Map<number, (FormatOption & { short: string })[]>();
    for (const f of this.formats() ?? []) {
      byGen.set(f.gen, [...(byGen.get(f.gen) ?? []), { ...f, short: f.name.replace(/^\[Gen \d+\] /, '') }]);
    }
    return [...byGen].sort(([a], [b]) => b - a).map(([gen, formats]) => ({ gen, formats }));
  });

  constructor() {
    inject(ShowdownService)
      .formats()
      .then((formats) => this.formats.set(formats))
      .catch((err) => {
        console.error(err);
        this.failed.set(true);
      });
  }
}
