import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { multiplierLabel } from '../../core/analysis';
import { LATEST_GEN } from '../../core/team-list';
import { defenseGroups, orderedTypes, pairMultiplier, pairTypes, typeProfile } from '../../core/type-explorer';
import { ShowdownService } from '../../services/showdown.service';
import { NgTemplateOutlet } from '@angular/common';
import { Icon } from '../../shared/icon/icon';
import { TypeChip } from '../../shared/type-chip/type-chip';

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// tools > type chart: one generation's full type chart, every dual type against one attacking type, and a single
// type explorer. works without a team
@Component({
  selector: 'app-types-page',
  imports: [Icon, NgTemplateOutlet, TypeChip],
  templateUrl: './types-page.html',
  styleUrl: './types-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TypesPage {
  private readonly showdown = inject(ShowdownService);

  protected readonly gens = Array.from({ length: LATEST_GEN }, (_, i) => LATEST_GEN - i);
  protected readonly gen = signal(LATEST_GEN);
  protected readonly label = multiplierLabel;
  protected readonly cap = cap;

  // showdown's chart for the generation, so older charts (gen 1, steel before gen 6) come out right
  protected readonly chart = resource({ params: () => this.gen(), loader: ({ params }) => this.showdown.typeChart(params) });
  protected readonly types = computed(() => (this.chart.hasValue() ? orderedTypes(this.chart.value()) : []));

  // picks fall back to the first type when the generation doesn't have them (no fairy before gen 6)
  private readonly picked = signal({ explore: 'water', attack: 'ground', first: 'water', second: 'ground' });
  private readonly pick = (key: 'explore' | 'attack' | 'first' | 'second') =>
    computed(() => (this.types().includes(this.picked()[key]) ? this.picked()[key] : (this.types()[0] ?? '')));
  protected readonly explore = this.pick('explore');
  protected readonly attack = this.pick('attack');
  protected readonly first = this.pick('first');
  protected readonly second = this.pick('second');

  protected readonly profile = computed(() => (this.chart.hasValue() && this.explore() ? typeProfile(this.chart.value(), this.explore()) : null));
  protected readonly pairName = computed(() => pairTypes(this.first(), this.second()).map(cap).join('/'));
  protected readonly pairGroups = computed(() =>
    this.chart.hasValue() && this.first() ? defenseGroups(this.chart.value(), pairTypes(this.first(), this.second())) : []);

  protected set(key: 'explore' | 'attack' | 'first' | 'second', value: string): void {
    this.picked.update((p) => ({ ...p, [key]: value }));
  }

  protected setGen(value: string): void {
    this.gen.set(Number(value));
  }

  protected selectPair(first: string, second: string): void {
    this.picked.update((p) => ({ ...p, first, second }));
  }

  protected single(attack: string, defend: string): number {
    return this.chart.value()?.[attack]?.[defend] ?? 1;
  }

  protected pair(first: string, second: string): number {
    return this.chart.hasValue() ? pairMultiplier(this.chart.value(), this.attack(), first, second) : 1;
  }
}
