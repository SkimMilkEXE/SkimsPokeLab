import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { coverage, matchupGrid, multiplierLabel, TypeChart } from '../../core/analysis';
import { DexPokemon } from '../../core/dex';
import { Team } from '../../core/models';
import { toID } from '../../core/names';
import { calcStats, findNature } from '../../core/stats';
import { GameVersion, teamGeneration } from '../../core/team-list';
import { TeamRepository } from '../../data/team-repository';
import { GameDataService } from '../../services/game-data.service';
import { ShowdownService } from '../../services/showdown.service';
import { Sprite } from '../../shared/sprite/sprite';
import { TypeChip } from '../../shared/type-chip/type-chip';

// type matchups, attack coverage and speed order for one team, using its generation's type chart
@Component({
  selector: 'app-analysis-page',
  imports: [RouterLink, Sprite, TypeChip],
  templateUrl: './analysis-page.html',
  styleUrl: './analysis-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalysisPage implements OnInit {
  private readonly repo = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly showdown = inject(ShowdownService);
  protected readonly teamId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly label = multiplierLabel;

  protected readonly team = signal<Team | null>(null);
  protected readonly state = signal<'loading' | 'missing' | 'ready'>('loading');
  protected readonly error = signal<string | null>(null);
  private readonly pokemon = signal<DexPokemon[]>([]);
  private readonly games = signal<GameVersion[]>([]);
  private readonly chart = signal<TypeChart | null>(null);
  private readonly moveInfo = signal(new Map<string, { type: string; category: string }>());

  protected readonly gen = computed(() => {
    const team = this.team();
    return team ? teamGeneration(team, this.games()) : 9;
  });

  private readonly byShowdownId = computed(
    () => new Map(this.pokemon().flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  );

  // members with dex data, in slot order. a member missing from the dex can't be analysed
  protected readonly members = computed(() =>
    [...(this.team()?.members ?? [])]
      .sort((a, b) => a.slot - b.slot)
      .flatMap((member) => {
        const entry = this.byShowdownId().get(toID(member.species));
        return entry ? [{ member, entry, name: member.nickname || member.species }] : [];
      }),
  );

  protected readonly grid = computed(() => {
    const chart = this.chart();
    return chart ? matchupGrid(chart, this.members().map((m) => ({ types: m.entry.types, ability: m.member.ability })), this.gen()) : [];
  });

  // only damaging moves count towards coverage
  protected readonly attackTypes = computed(() =>
    this.members()
      .flatMap((m) => m.member.moves)
      .map((move) => this.moveInfo().get(move))
      .filter((info) => info && info.category !== 'Status')
      .map((info) => info?.type ?? ''),
  );

  protected readonly coverage = computed(() => {
    const chart = this.chart();
    return chart ? coverage(chart, this.attackTypes()) : [];
  });
  protected readonly coveredCount = computed(() => this.coverage().filter((c) => c.best > 1).length);

  // final speed, fastest first; the bar is relative to the fastest member
  protected readonly speeds = computed(() => {
    const rows = this.members()
      .map(({ member, entry, name }) => ({
        name,
        species: member.species,
        sprite: entry.sprite,
        base: entry.stats.spe,
        speed: calcStats(entry.stats, member.ivs, member.evs, member.level, findNature(member.nature), entry.key === 'shedinja').spe,
      }))
      .sort((a, b) => b.speed - a.speed);
    const fastest = rows[0]?.speed ?? 1;
    return rows.map((r) => ({ ...r, percent: Math.round((r.speed / fastest) * 100) }));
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
      const moves = [...new Set(team.members.flatMap((m) => m.moves))];
      const [chart, info] = await Promise.all([this.showdown.typeChart(this.gen()), this.showdown.moveInfo(moves, this.gen())]);
      this.chart.set(chart);
      this.moveInfo.set(info);
    } catch (err) {
      console.error(err);
      this.error.set('The type chart or Pokédex data could not be loaded, so the analysis is unavailable.');
    }
  }
}
