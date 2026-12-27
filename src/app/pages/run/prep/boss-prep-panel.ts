import { ChangeDetectionStrategy, Component, computed, inject, input, resource } from '@angular/core';
import { Boss } from '../../../core/bosses';
import { BOSS_PREP_RULES } from '../../../core/boss-prep';
import { Run } from '../../../core/models';
import { toID } from '../../../core/names';
import { soulLinkPrep } from '../../../core/soul-link';
import { GameDataService } from '../../../services/game-data.service';
import { RunService } from '../../../services/run.service';
import { Icon } from '../../../shared/icon/icon';
import { RunStore } from '../run-store';

// the best six living pokemon for the next boss, each with its calc numbers, and what to catch next (milestone 9)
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
  private readonly gameData = inject(GameDataService);
  protected readonly pickCount = BOSS_PREP_RULES.pick;
  protected readonly areasAhead = BOSS_PREP_RULES.areasAhead;

  // re-runs whenever a catch moves, the party changes or the next boss changes
  protected readonly prep = resource({
    params: () => {
      const boss = this.boss();
      // soul link: a pokemon whose pair is dead or broken can't be picked
      const skip = new Set(this.store.pairsFor(this.run().rules).filter((p) => p.state === 'dead' || p.state === 'broken').flatMap((p) => (p.mine ? [p.mine.id] : [])));
      return boss ? { game: this.run().game, boss, cap: this.cap(), caught: this.store.caught(), party: this.store.party(), skip } : undefined;
    },
    loader: ({ params: p }) => this.runService.bossPrep(p.game, p.boss, p.cap, p.caught, p.party, p.skip),
  });

  // soul link: each pick brings its pair, and the type clause decides the six. applied after the calcs, so a new
  // partner code re-sorts without running them again
  private readonly dex = resource({
    params: () => this.run().game,
    loader: async ({ params }) => new Map((await this.gameData.getPokemon(params)).flatMap((p) => (p.showdown ? [[toID(p.showdown), p.types[0]] as const] : []))),
  });
  protected readonly result = computed(() => {
    const result = this.prep.hasValue() ? this.prep.value() : null;
    const partner = this.store.partner();
    if (!result || !partner) return result;
    const dex = this.dex.hasValue() ? this.dex.value() : null;
    return soulLinkPrep(result, this.store.pairsFor(this.run().rules), this.run().rules, partner.trainer, (s) => dex?.get(toID(s)) ?? null);
  });

  // what to catch next: re-runs when an encounter is logged or a catch changes
  protected readonly tips = resource({
    params: () => {
      const boss = this.boss();
      return boss ? { game: this.run().game, boss, cap: this.cap(), encounters: this.store.encounters(), caught: this.store.caught() } : undefined;
    },
    loader: ({ params: p }) => this.runService.encounterTips(p.game, p.boss, p.cap, p.encounters, p.caught),
  });
}
