import { ChangeDetectionStrategy, Component, inject, input, resource } from '@angular/core';
import { Boss } from '../../../core/bosses';
import { BOSS_PREP_RULES } from '../../../core/boss-prep';
import { Run } from '../../../core/models';
import { RunService } from '../../../services/run.service';
import { Icon } from '../../../shared/icon/icon';
import { RunStore } from '../run-store';

// the best six living pokemon for the next boss, each with its calc numbers (milestone 9)
@Component({
  selector: 'app-boss-prep-panel',
  imports: [Icon],
  templateUrl: './boss-prep-panel.html',
  styleUrl: './boss-prep-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BossPrepPanel {
  readonly run = input.required<Run>();
  readonly boss = input.required<Boss | null>();
  readonly cap = input.required<number | null>();

  private readonly store = inject(RunStore);
  private readonly runService = inject(RunService);
  protected readonly pickCount = BOSS_PREP_RULES.pick;

  // re-runs whenever a catch moves, the party changes or the next boss changes
  protected readonly prep = resource({
    params: () => {
      const boss = this.boss();
      return boss ? { game: this.run().game, boss, cap: this.cap(), caught: this.store.caught(), party: this.store.party() } : undefined;
    },
    loader: ({ params: p }) => this.runService.bossPrep(p.game, p.boss, p.cap, p.caught, p.party),
  });
}
