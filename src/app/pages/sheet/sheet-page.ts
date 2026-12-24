import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toPng } from 'html-to-image';
import { teamFileName } from '../../core/backup';
import { DexPokemon } from '../../core/dex';
import { formatEvs, STAT_LABELS } from '../../core/members';
import { RunPokemon, Team } from '../../core/models';
import { toID } from '../../core/names';
import { defaultLayout, SheetLayout, sheetFields, sheetText } from '../../core/sheet';
import { fallenLine, fallenText } from '../../core/nuzlocke';
import { exportTeam } from '../../core/showdown-text';
import { calcStats, findNature, STAT_KEYS } from '../../core/stats';
import { GameVersion, teamGeneration } from '../../core/team-list';
import { RunRepository } from '../../data/run-repository';
import { TeamRepository } from '../../data/team-repository';
import { FileService } from '../../services/file.service';
import { GameDataService } from '../../services/game-data.service';
import { ShowdownService } from '../../services/showdown.service';
import { Sprite } from '../../shared/sprite/sprite';
import { TypeChip } from '../../shared/type-chip/type-chip';
import { Icon } from '../../shared/icon/icon';

// trainer name and format labels stay on this computer only (not in the database or backups)
const TRAINER_KEY = 'pokelab.sheet.trainer';
const labelKey = (teamId: string) => `pokelab.sheet.label.${teamId}`;

const LAYOUTS: { layout: SheetLayout; label: string }[] = [
  { layout: 'open', label: 'Open team sheet' },
  { layout: 'full', label: 'Full sheet' },
  { layout: 'showdown', label: 'Showdown text' },
];

// a read-only view of the team for sharing, printing and tournaments
@Component({
  selector: 'app-sheet-page',
  imports: [RouterLink, Sprite, TypeChip, Icon],
  templateUrl: './sheet-page.html',
  styleUrl: './sheet-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetPage implements OnInit {
  private readonly repo = inject(TeamRepository);
  private readonly runs = inject(RunRepository);
  private readonly gameData = inject(GameDataService);
  private readonly showdown = inject(ShowdownService);
  private readonly files = inject(FileService);
  protected readonly teamId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly layouts = LAYOUTS;
  protected readonly statKeys = STAT_KEYS;
  protected readonly statLabels = STAT_LABELS;
  protected readonly formatEvs = formatEvs;

  protected readonly team = signal<Team | null>(null);
  protected readonly state = signal<'loading' | 'missing' | 'ready'>('loading');
  protected readonly error = signal<string | null>(null);
  protected readonly status = signal(''); // result of the last copy or save
  private readonly pokemon = signal<DexPokemon[]>([]);
  private readonly games = signal<GameVersion[]>([]);
  protected readonly moveTypes = signal(new Map<string, { type: string }>());
  protected readonly fallenLine = fallenLine;

  // a nuzlocke run's dead, for the fallen section; empty for other teams
  private readonly runPokemon = signal<RunPokemon[]>([]);
  protected readonly fallen = computed(() =>
    this.runPokemon().filter((p) => p.status === 'dead').map((p) => ({ p, sprite: this.byShowdownId().get(toID(p.species))?.sprite ?? null })));

  protected readonly layout = signal<SheetLayout>('full');
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  protected readonly trainer = signal(localStorage.getItem(TRAINER_KEY) ?? '');
  private readonly labelOverride = signal(localStorage.getItem(labelKey(this.teamId)) ?? '');

  // the format id, or the game's name for a playthrough, unless the user typed their own label
  protected readonly label = computed(() => {
    const team = this.team();
    if (this.labelOverride()) return this.labelOverride();
    if (team?.mode === 'competitive') return team.format ?? '';
    return this.games().find((g) => g.key === team?.game)?.name ?? team?.game ?? '';
  });

  protected readonly fields = computed(() => sheetFields(this.layout(), this.team()?.mode ?? 'competitive'));
  protected readonly showdownText = computed(() => exportTeam(this.team()?.members ?? []));

  private readonly byShowdownId = computed(
    () => new Map(this.pokemon().flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  );

  protected readonly cards = computed(() =>
    [...(this.team()?.members ?? [])]
      .sort((a, b) => a.slot - b.slot)
      .map((member) => {
        const entry = this.byShowdownId().get(toID(member.species)) ?? null;
        const stats = entry
          ? calcStats(entry.stats, member.ivs, member.evs, member.level, findNature(member.nature), entry.key === 'shedinja')
          : null;
        return { member, entry, stats };
      }),
  );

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
    this.layout.set(defaultLayout(team));

    try {
      const [pokemon, versions] = await Promise.all([this.gameData.getPokemon(this.team()?.game), this.gameData.getVersions()]);
      this.pokemon.set(pokemon);
      this.games.set(versions);
    } catch (err) {
      console.error(err);
      this.error.set('Pokédex data could not be loaded, so sprites, types and stats are missing.');
    }
    if (team.runId) {
      try {
        this.runPokemon.set(await this.runs.listPokemon(team.runId));
      } catch (err) {
        console.error(err);
        this.error.set("The run's fallen Pokémon could not be loaded.");
      }
    }
    // move colors are a nice-to-have; the sheet still works without them
    try {
      const moves = [...new Set(team.members.flatMap((m) => m.moves))];
      this.moveTypes.set(await this.showdown.moveInfo(moves, teamGeneration(team, this.games()), await this.gameData.getPatch(team.game)));
    } catch (err) {
      console.error(err);
    }
  }

  // ---------- editable header ----------

  protected setTrainer(value: string): void {
    const trainer = value.trim();
    this.trainer.set(trainer);
    localStorage.setItem(TRAINER_KEY, trainer);
  }

  // clearing the label goes back to the format or game
  protected setLabel(input: HTMLInputElement): void {
    const label = input.value.trim();
    this.labelOverride.set(label);
    if (label) localStorage.setItem(labelKey(this.teamId), label);
    else localStorage.removeItem(labelKey(this.teamId));
    input.value = this.label();
  }

  protected async rename(input: HTMLInputElement): Promise<void> {
    const team = this.team();
    const name = input.value.trim();
    if (!team || !name || name === team.name) {
      input.value = team?.name ?? '';
      return;
    }
    const updated = { ...team, name, updatedAt: Date.now() };
    try {
      this.error.set(null);
      await this.repo.saveTeam(updated);
      this.team.set(updated);
    } catch (err) {
      console.error(err);
      input.value = team.name;
      this.error.set('The new name could not be saved.');
    }
  }

  // ---------- actions ----------

  protected copySheet(): Promise<void> {
    const team = this.team();
    if (!team) return Promise.resolve();
    const layout = this.layout() === 'full' ? 'full' : 'open';
    const text = [sheetText({ trainer: this.trainer(), teamName: team.name, label: this.label() }, team, layout), fallenText(this.runPokemon())]
      .filter(Boolean)
      .join('\n');
    return this.copy(text, layout === 'full' ? 'Full sheet copied.' : 'Open team sheet copied.');
  }

  protected copyShowdown(): Promise<void> {
    return this.copy(this.showdownText(), "Showdown text copied. Paste it into Showdown's Import.");
  }

  private async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.status.set(done);
    } catch {
      this.status.set('Copying was blocked by the system. Try again, or use the Showdown text tab and select the text.');
    }
  }

  // the print stylesheet hides everything but the sheet; windows' "microsoft print to pdf" saves it as a pdf
  protected print(): void {
    window.print();
  }

  protected async saveImage(): Promise<void> {
    const team = this.team();
    const sheet = this.sheet()?.nativeElement;
    if (!team || !sheet) return;
    try {
      this.error.set(null);
      // 2x so the png stays sharp when posted to discord or social sites
      const dataUrl = await toPng(sheet, { pixelRatio: 2, backgroundColor: '#ffffff' });
      const bytes = new Uint8Array(await (await fetch(dataUrl)).arrayBuffer());
      const name = teamFileName(team.name).replace(/\.team$/, '.png');
      if (await this.files.saveFile(name, bytes, [{ name: 'PNG image', extensions: ['png'] }])) this.status.set('Image saved.');
    } catch (err) {
      console.error(err);
      this.error.set('The image could not be saved. Try printing to PDF instead.');
    }
  }
}
