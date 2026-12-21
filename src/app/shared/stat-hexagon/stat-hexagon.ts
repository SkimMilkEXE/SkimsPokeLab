import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface HexStat {
  label: string;
  value: number;
  max?: number; // what reaches the edge, HEX_MAX when left out
}

// the default edge value: base stats around this fill the chart; anything higher sits on the edge
export const HEX_MAX = 200;
const RADIUS = 80;

// a point on the chart: corner i of six, clockwise from the top, at a share of the radius
export function hexPoint(i: number, share: number, radius = RADIUS): [number, number] {
  const angle = (Math.PI / 3) * i - Math.PI / 2;
  return [round(Math.cos(angle) * radius * share), round(Math.sin(angle) * radius * share)];
}

// the stat shape's corners, each value as a share of its max, capped at the edge
export function hexShape(stats: HexStat[], radius = RADIUS): [number, number][] {
  return stats.map((s, i) => hexPoint(i, Math.min(Math.max(s.value, 0) / (s.max ?? HEX_MAX), 1), radius));
}

function round(n: number): number {
  return Math.round(n * 10) / 10 + 0; // + 0 turns -0 into 0
}

const toPoints = (corners: [number, number][]) => corners.map(([x, y]) => `${x},${y}`).join(' ');

// six stats as a hexagon: guide rings, then the stat shape in --t1, labels at the corners.
// decorative next to the stat table, which has the same numbers
@Component({
  selector: 'app-stat-hexagon',
  template: `
    <svg viewBox="-130 -118 260 236" aria-hidden="true">
      @for (ring of rings; track ring) {
        <polygon class="ring" [attr.points]="ring" />
      }
      @for (spoke of spokes; track $index) {
        <line class="ring" x1="0" y1="0" [attr.x2]="spoke[0]" [attr.y2]="spoke[1]" />
      }
      <polygon class="shape" [attr.points]="shape()" />
      @for (label of labels(); track label.text) {
        <text [attr.x]="label.x" [attr.y]="label.y">
          <tspan class="name">{{ label.text }}</tspan>
          <tspan class="value" [attr.x]="label.x" dy="1.1em">{{ label.value }}</tspan>
        </text>
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
    }

    svg {
      width: 100%;
      height: auto;
      overflow: visible;
    }

    .ring {
      fill: none;
      stroke: var(--line);
      stroke-width: 1;
    }

    .shape {
      fill: color-mix(in srgb, var(--t1, var(--reagent)) 35%, transparent);
      stroke: var(--t1, var(--reagent));
      stroke-width: 2.5;
      stroke-linejoin: round;
    }

    text {
      fill: var(--ink-muted);
      font: 600 13px var(--font-label);
      text-anchor: middle;
      dominant-baseline: middle;
    }

    .value {
      fill: var(--ink);
      font-weight: 800;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatHexagon {
  readonly stats = input.required<HexStat[]>();

  protected readonly rings = [1 / 3, 2 / 3, 1].map((share) => toPoints([0, 1, 2, 3, 4, 5].map((i) => hexPoint(i, share))));
  protected readonly spokes = [0, 1, 2, 3, 4, 5].map((i) => hexPoint(i, 1));

  protected readonly shape = computed(() => toPoints(hexShape(this.stats())));

  // labels sit just outside each corner, nudged up so the two lines centre on it
  protected readonly labels = computed(() =>
    this.stats().map((s, i) => {
      const [x, y] = hexPoint(i, 1.28);
      return { text: s.label, value: s.value, x, y: round(y - 6) };
    }),
  );
}
