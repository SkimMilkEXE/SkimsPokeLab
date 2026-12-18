import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import meta from '../../../assets/data/meta.json';

const { size: CELL, columns: COLUMNS } = meta.sprites;

// one pokemon from the sprite sheet (assets/data/sprites.png), scaled to `size` pixels
@Component({
  selector: 'app-sprite',
  template: '',
  styleUrl: './sprite.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'img',
    '[attr.aria-label]': 'label()',
    '[class.missing]': 'index() === null',
    '[class.smooth]': 'size() < cell',
    '[class.shiny]': 'shiny()',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.background-size.px]': 'size() * columns',
    '[style.background-position]': 'position()',
  },
})
export class Sprite {
  readonly index = input.required<number | null>();
  readonly label = input.required<string>();
  readonly size = input(CELL);
  readonly shiny = input<boolean | undefined>(false); // sprites-shiny.png has the same cells

  protected readonly columns = COLUMNS;
  protected readonly cell = CELL;

  protected readonly position = computed(() => {
    const i = this.index();
    if (i === null) return null;
    const s = this.size();
    return `${-(i % COLUMNS) * s}px ${-Math.floor(i / COLUMNS) * s}px`;
  });
}
