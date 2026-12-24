import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BossFile } from '../../core/bosses';
import { Run, RunStatus } from '../../core/models';
import { nextBoss, RULE_INFO } from '../../core/nuzlocke';
import { SOUL_LINK_INFO } from '../../core/soul-link';
import { RunRepository } from '../../data/run-repository';
import { GameDataService } from '../../services/game-data.service';
import { Icon } from '../../shared/icon/icon';
import { BoxPanel } from './box/box-panel';
import { EncountersPanel } from './encounters/encounters-panel';
import { PartnerPanel } from './partner/partner-panel';
import { BossPrepPanel } from './prep/boss-prep-panel';
import { RunStore } from './run-store';

interface RunData {
  run: Run;
  bosses: BossFile | null;
  gameName: string;
}

const STATUS_OPTIONS: { value: RunStatus; label: string }[] = [
  { value: 'active', label: 'In progress' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
  { value: 'abandoned', label: 'Abandoned' },
];

// one nuzlocke run: encounters, party, box, graveyard, rules and bosses with level caps (milestone 8)
@Component({
  selector: 'app-run-page',
  imports: [RouterLink, Icon, EncountersPanel, BoxPanel, BossPrepPanel, PartnerPanel],
  providers: [RunStore],
  templateUrl: './run-page.html',
  styleUrl: './run-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunPage {
  private readonly runs = inject(RunRepository);
  private readonly store = inject(RunStore);
  private readonly gameData = inject(GameDataService);

  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  protected readonly statusOptions = STATUS_OPTIONS;
  protected readonly ruleInfo = RULE_INFO;
  protected readonly soulLinkInfo = SOUL_LINK_INFO;
  protected readonly error = signal<string | null>(null);

  protected readonly data = resource({
    params: () => this.id,
    loader: async ({ params: id }): Promise<RunData | null> => {
      const run = await this.runs.getRun(id);
      if (!run) return null;
      const [versions, beaten] = await Promise.all([
        this.gameData.getVersions(), this.runs.listBosses(id), this.store.load(id),
      ]);
      const version = versions.find((v) => v.key === run.game);
      this.beaten.set(new Set(beaten.map((b) => b.bossId)));
      return {
        run,
        bosses: version ? await this.gameData.getBosses(version.versionGroup) : null,
        gameName: version?.name ?? run.game,
      };
    },
  });

  // kept apart from the loaded data so ticking a boss doesn't reload the page
  protected readonly beaten = signal<ReadonlySet<string>>(new Set());

  protected readonly next = computed(() => {
    const data = this.data.hasValue() ? this.data.value() : null;
    return data?.bosses ? nextBoss(data.bosses.bosses, this.beaten()) : null;
  });

  protected async setBeaten(run: Run, bossId: string, on: boolean): Promise<void> {
    const before = this.beaten();
    const after = new Set(before);
    if (on) after.add(bossId);
    else after.delete(bossId);
    this.beaten.set(after);
    try {
      this.error.set(null);
      await this.runs.setBossBeaten(run.id, bossId, on ? Date.now() : null);
    } catch (err) {
      console.error(err);
      this.beaten.set(before);
      this.error.set("That couldn't be saved. The boss list shows what's saved.");
    }
  }

  protected runSaved(run: Run): void {
    this.data.update((d) => (d ? { ...d, run } : d));
  }

  protected async setStatus(run: Run, status: RunStatus): Promise<void> {
    const updated = { ...run, status, updatedAt: Date.now() };
    try {
      this.error.set(null);
      await this.runs.saveRun(updated);
      this.data.update((d) => (d ? { ...d, run: updated } : d));
    } catch (err) {
      console.error(err);
      this.error.set("The run's status couldn't be saved.");
    }
  }
}
