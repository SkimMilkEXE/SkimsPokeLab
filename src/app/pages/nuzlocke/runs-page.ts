import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BooleanRule, Run, RunRules } from '../../core/models';
import { DEFAULT_RULES, newRun, RULE_INFO } from '../../core/nuzlocke';
import { SOUL_LINK_INFO } from '../../core/soul-link';
import { GameVersion, playthroughGames } from '../../core/team-list';
import { GameSelect } from '../../shared/game-select/game-select';
import { RunRepository } from '../../data/run-repository';
import { TeamRepository } from '../../data/team-repository';
import { GameDataService } from '../../services/game-data.service';
import { Icon } from '../../shared/icon/icon';

const STATUS_LABELS: Record<Run['status'], string> = { active: 'In progress', won: 'Won', lost: 'Lost', abandoned: 'Abandoned' };

// nuzlocke runs: the list, and the form to start a new one
@Component({
  selector: 'app-runs-page',
  imports: [DatePipe, RouterLink, Icon, GameSelect],
  templateUrl: './runs-page.html',
  styleUrl: './runs-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunsPage implements OnInit {
  private readonly runs = inject(RunRepository);
  private readonly teams = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly router = inject(Router);

  protected readonly ruleInfo = RULE_INFO;
  protected readonly soulLinkInfo = SOUL_LINK_INFO;
  protected readonly statusLabels = STATUS_LABELS;

  protected readonly list = signal<Run[] | null>(null);
  protected readonly games = signal<GameVersion[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly confirmDelete = signal<string | null>(null);

  // new run form
  protected readonly name = signal('');
  protected readonly game = signal('');
  protected readonly rules = signal<RunRules>({ ...DEFAULT_RULES });

  private readonly gameNames = computed(() => new Map(this.games().map((g) => [g.key, g.name])));

  async ngOnInit(): Promise<void> {
    try {
      const [runs, versions] = await Promise.all([this.runs.listRuns(), this.gameData.getVersions()]);
      this.games.set(playthroughGames(versions));
      this.list.set(runs);
    } catch (err) {
      console.error(err);
      this.error.set("Your runs couldn't be loaded. Try restarting the app.");
      this.list.set([]);
    }
  }

  protected gameName(key: string): string {
    return this.gameNames().get(key) ?? key;
  }

  // soul link options only exist while it's on, so a plain run never stores them
  protected setSoulLink(on: boolean): void {
    this.rules.update((r) => {
      const plain: RunRules = { dupes: r.dupes, shiny: r.shiny, species: r.species, setMode: r.setMode };
      return on ? { ...plain, soulLink: true, linkStarters: false, typeClause: 'off' } : plain;
    });
  }

  protected setRule(key: BooleanRule, on: boolean): void {
    this.rules.update((r) => ({ ...r, [key]: on }));
  }

  // saves the run, then its party team; if the team fails the run is removed again so nothing is left half made
  protected async create(): Promise<void> {
    if (!this.game() || this.creating()) return;
    this.creating.set(true);
    this.error.set(null);
    const { run, team } = newRun({
      id: crypto.randomUUID(), teamId: crypto.randomUUID(), name: this.name(), game: this.game(), rules: this.rules(), now: Date.now(),
    });
    try {
      await this.runs.saveRun(run);
      try {
        await this.teams.saveTeam(team);
      } catch (err) {
        await this.runs.deleteRun(run.id);
        throw err;
      }
      await this.router.navigate(['/nuzlocke', run.id]);
    } catch (err) {
      console.error(err);
      this.error.set("The run couldn't be created. Nothing was saved.");
    } finally {
      this.creating.set(false);
    }
  }

  protected async remove(id: string): Promise<void> {
    this.confirmDelete.set(null);
    try {
      await this.runs.deleteRun(id);
      this.list.update((runs) => runs?.filter((r) => r.id !== id) ?? null);
    } catch (err) {
      console.error(err);
      this.error.set("The run couldn't be deleted.");
    }
  }
}
