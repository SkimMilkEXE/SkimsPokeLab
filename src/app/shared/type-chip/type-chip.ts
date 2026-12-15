import { ChangeDetectionStrategy, Component, input } from '@angular/core';

// a pokemon type as a small colored label
@Component({
  selector: 'app-type-chip',
  template: '{{ type() }}',
  styleUrl: './type-chip.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-type]': 'type()' },
})
export class TypeChip {
  readonly type = input.required<string>();
}
