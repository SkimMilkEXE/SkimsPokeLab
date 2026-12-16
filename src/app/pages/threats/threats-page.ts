import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DexPokemon } from '../../core/dex';
import { newMember, setMember } from '../../core/members';
import { Team } from '../../core/models';
import { toID } from '../../core/names';
import { GameVersion, teamGeneration } from '../../core/team-list';
import { THREAT_RULES, ThreatResult } from '../../core/threats';
import { UsageSource } from '../../core/usage';
import { TeamRepository } from '../../data/team-repository';
import { AutoBuildService } from '../../services/auto-build.service';
import { GameDataService } from '../../services/game-data.service';
import { HelperService } from '../../services/helper.service';
import { Sprite } from '../../shared/sprite/sprite';

type Check =
  | { kind: 'running' | 'no-format' | 'no-members' | 'no-stats' | 'failed' }
  | { kind: 'ready'; source: UsageSource; results: ThreatResult[] };

// threat check (plan 6.2 B): the format's most used pokemon calculated against the team, threats first
@Component({
  selector: 'app-threats-page',
  imports: [NgTemplateOutlet, RouterLink, Sprite],
  templateUrl: './threats-page.html',
  styleUrl: './threats-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThreatsPage implements OnInit {
  private readonly repo = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly helper = inject(HelperService);
  private readonly builder = inject(AutoBuildService);
  protected readonly teamId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly rules = THREAT_RULES;
  protected readonly team = signal<Team | null>(null);
  protected readonly state = signal<'loading' | 'missing' | 'ready'>('loading');
  protected readonly error = signal<string | null>(null);
  protected readonly check = signal<Check>({ kind: 'running' });
  protected readonly fixing = signal<string | null>(null); // the threat whose "fix it" list is open
  protected readonly adding = signal<string | null>(null);
  private readonly pokemon = signal<DexPokemon[]>([]);
  private readonly games = signal<GameVersion[]>([]);

  private readonly byShowdownId = computed(
    () => new Map(this.pokemon().flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  );
  protected spriteOf(species: string): number | null {
    return this.byShowdownId().get(toID(species))?.sprite ?? null;
  }

  protected readonly threats = computed(() => {
    const check = this.check();
    return check.kind === 'ready' ? check.results.filter((r) => r.isThreat) : [];
  });
  protected readonly answered = computed(() => {
    const check = this.check();
    return check.kind === 'ready' ? check.results.filter((r) => !r.isThreat) : [];
  });
  protected readonly emptySlot = computed(() => {
    const used = new Set(this.team()?.members.map((m) => m.slot));
    return [0, 1, 2, 3, 4, 5].find((slot) => !used.has(slot)) ?? null;
  });

  async ngOnInit(): Promise<void> {
    let team: Team | null;
    try {
      team = await this.repo.getTeam(this.teamId);
    } catch (err) {
      console.error(err);
      this.error.set('This team could not be loaded.');
      this.state.set('missing');
      return;
    }
    this.team.set(team);
    this.state.set(team ? 'ready' : 'missing');
    if (!team) return;
    try {
      const [pokemon, versions] = await Promise.all([this.gameData.getPokemon(), this.gameData.getVersions()]);
      this.pokemon.set(pokemon);
      this.games.set(versions);
    } catch (err) {
      console.error(err); // sprites only; the check still runs
    }
    await this.run(team);
  }

  private async run(team: Team): Promise<void> {
    if (!team.format) return this.check.set({ kind: 'no-format' });
    if (!team.members.length) return this.check.set({ kind: 'no-members' });
    this.check.set({ kind: 'running' });
    try {
      const found = await this.helper.threats(team.format, team.members, teamGeneration(team, this.games()));
      this.check.set(found ? { kind: 'ready', ...found } : { kind: 'no-stats' });
    } catch (err) {
      console.error(err);
      this.check.set({ kind: 'failed' });
    }
  }

  // fix it: adds one of smogon's checks for a threat to the first empty slot with its common set, then checks again
  protected async addFix(species: string): Promise<void> {
    const team = this.team();
    const slot = this.emptySlot();
    const entry = this.byShowdownId().get(toID(species));
    if (!team || slot === null) return;
    if (!entry?.showdown) {
      this.error.set(`${species} isn't in the bundled Pokédex, so it can't be added from here.`);
      return;
    }
    this.adding.set(species);
    try {
      this.error.set(null);
      const member = newMember(slot, entry.showdown, entry.abilities[0]?.name ?? null, team.mode);
      const built = await this.builder.build(member, entry, team, teamGeneration(team, this.games()));
      const updated = { ...setMember(team, built.member), updatedAt: Date.now() };
      await this.repo.saveTeam(updated);
      this.team.set(updated);
      this.fixing.set(null);
      await this.run(updated);
    } catch (err) {
      console.error(err);
      this.error.set(`${species} could not be added. Your team was not changed.`);
    } finally {
      this.adding.set(null);
    }
  }
}
