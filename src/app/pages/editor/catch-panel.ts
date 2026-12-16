import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { DexPokemon } from '../../core/dex';
import { CatchRow, EvolutionStep, RunService } from '../../services/run.service';

type CatchState =
  | { kind: 'loading' | 'failed' | 'no-data' }
  | { kind: 'ready'; via: DexPokemon | null; rows: CatchRow[] };

// where to catch one pokemon in a playthrough game and how it evolves there, from pokeapi's data
@Component({
  selector: 'app-catch-panel',
  templateUrl: './catch-panel.html',
  styleUrl: './catch-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatchPanel {
  private readonly run = inject(RunService);

  readonly game = input.required<string>(); // version key, e.g. emerald
  readonly gameName = input.required<string>();
  readonly entry = input.required<DexPokemon>();

  protected readonly state = signal<CatchState>({ kind: 'loading' });
  protected readonly evolutions = signal<EvolutionStep[] | 'failed' | null>(null); // null while loading
  private request = 0;

  constructor() {
    effect(() => {
      const game = this.game();
      const entry = this.entry();
      untracked(() => this.load(game, entry));
    });
  }

  private async load(game: string, entry: DexPokemon): Promise<void> {
    const request = ++this.request;
    this.state.set({ kind: 'loading' });
    this.evolutions.set(null);
    this.run.evolutions(game, entry).then(
      (steps) => request === this.request && this.evolutions.set(steps),
      (err) => {
        console.error(err);
        if (request === this.request) this.evolutions.set('failed');
      },
    );
    try {
      const found = await this.run.whereToCatch(game, entry);
      if (request !== this.request) return; // a newer request took over
      this.state.set(found.hasData ? { kind: 'ready', via: found.via, rows: found.rows } : { kind: 'no-data' });
    } catch (err) {
      console.error(err);
      if (request === this.request) this.state.set({ kind: 'failed' });
    }
  }
}
