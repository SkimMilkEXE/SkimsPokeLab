import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, model } from '@angular/core';
import { GameVersion, groupGames } from '../../core/team-list';

// a game picker as two short dropdowns: generation (or rom hacks), then a game in it.
// one long list of every game meant a lot of scrolling
@Component({
  selector: 'app-game-select',
  // the generation dropdown fits its text; the second one takes the rest and can shrink
  styles: ':host { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.5rem; } select { width: 100%; }',
  template: `
    <select #groupSelect aria-label="Generation" (change)="pickGroup(groupSelect.value)">
      <option value="" [selected]="!group()">{{ placeholder() }}</option>
      @for (g of groups(); track g.label) {
        <option [value]="g.label" [selected]="g.label === group()">{{ g.label }}</option>
      }
    </select>
    <select #gameSelect aria-label="Game" [disabled]="!games().length" (change)="value.set(gameSelect.value)">
      <option value="" [selected]="!value()">Game</option>
      @for (g of games(); track g.key) {
        <option [value]="g.key" [selected]="g.key === value()">{{ g.name }}</option>
      }
    </select>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameSelect {
  readonly versions = input.required<GameVersion[]>();
  readonly placeholder = input('Generation');
  readonly value = model(''); // a game key, '' for none

  protected readonly groups = computed(() => groupGames(this.versions()));

  // follows the chosen game's group, but keeps a group picked by hand while no game is chosen yet
  protected readonly group = linkedSignal<string, string>({
    source: this.value,
    computation: (key, previous) => this.groups().find((g) => g.games.some((v) => v.key === key))?.label ?? previous?.value ?? '',
  });

  protected readonly games = computed(() => this.groups().find((g) => g.label === this.group())?.games ?? []);

  protected pickGroup(label: string): void {
    this.group.set(label);
    if (!this.games().some((g) => g.key === this.value())) this.value.set('');
  }
}
