import { ChangeDetectionStrategy, Component, input } from '@angular/core';

// a pokemon type as a small colored label
@Component({
  selector: 'app-type-chip',
  template: '{{ label() ?? type() }}',
  styleUrl: './type-chip.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-type]': 'type()' },
})
export class TypeChip {
  readonly type = input.required<string>();
  readonly label = input<string | null>(null); // shorter text, e.g. "fir" for tight chart columns
}
