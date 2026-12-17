import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { exportBackup, parseBackup } from '../../core/backup';
import { Folder, Team, TeamMember, TeamMode } from '../../core/models';
import { toID } from '../../core/names';
import { NameLookup, parseShowdown, toMembers } from '../../core/showdown-text';
import {
  createTeam, duplicateTeam, filterTeams, GameVersion, groupTeams, MODES, playthroughGames, teamGeneration,
} from '../../core/team-list';
import { TeamRepository } from '../../data/team-repository';
import { FileFilter, FileService } from '../../services/file.service';
import { GameDataService } from '../../services/game-data.service';
import { ShowdownService } from '../../services/showdown.service';
import { FormatSelect } from '../../shared/format-select/format-select';
import { Sprite } from '../../shared/sprite/sprite';
import { Icon } from '../../shared/icon/icon';
import { IconName } from '../../shared/icon/icons';

const SLOTS = [0, 1, 2, 3, 4, 5];
const BACKUP_FILES: FileFilter[] = [{ name: 'Showdown backup', extensions: ['txt'] }];
const OPEN_FILES: FileFilter[] = [{ name: 'Teams and backups', extensions: ['team', 'txt'] }];

@Component({
  selector: 'app-teams-page',
  imports: [DatePipe, FormsModule, RouterLink, FormatSelect, Sprite, Icon],
  templateUrl: './teams-page.html',
  styleUrl: './teams-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamsPage implements OnInit {
  private readonly repo = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly showdown = inject(ShowdownService);
  private readonly router = inject(Router);
  private readonly files = inject(FileService);

  protected readonly modes = MODES;
  protected readonly modeIcons: Record<TeamMode, IconName> = { competitive: 'trophy', normal: 'map', nuzlocke: 'stone' };
  protected readonly slots = SLOTS;

  protected readonly teams = signal<Team[]>([]);
  protected readonly folders = signal<Folder[]>([]);
  protected readonly games = signal<GameVersion[]>([]);
  private readonly sprites = signal(new Map<string, number>()); // showdown id -> sprite sheet index
  protected readonly error = signal<string | null>(null);

  protected readonly query = signal('');
  protected readonly folderId = signal<string | null>(null); // null = all teams

  // row state: only one row is renamed or confirming delete at a time
  protected readonly renamingId = signal<string | null>(null);
  protected readonly renameText = signal('');
  protected readonly confirmDeleteId = signal<string | null>(null);

  // new team panel
  protected readonly creating = signal(false);
  protected readonly draftMode = signal<TeamMode>('competitive');
  protected readonly draftName = signal('');
  protected readonly draftFormat = signal('');
  protected readonly draftGame = signal('');

  // showdown import panel. problems stay on screen after a partial import, with a link to the new team
  protected readonly importing = signal(false);
  protected readonly importName = signal('');
  protected readonly importFormat = signal('gen9ou');
  protected readonly importText = signal('');
  protected readonly importBusy = signal(false);
  protected readonly importProblems = signal<string[]>([]);
  protected readonly importedId = signal<string | null>(null);

  // result of the last backup or restore
  protected readonly notice = signal<{ text: string; problems: string[] } | null>(null);

  // new folder input
  protected readonly addingFolder = signal(false);
  protected readonly folderName = signal('');

  private readonly gameNames = computed(() => new Map(this.games().map((g) => [g.key, g.name])));

  // showdown's display names ("[Gen 9] OU"); the ids show until they load, and for retired formats
  private readonly formats = resource({ loader: () => this.showdown.formats() });
  private readonly formatNames = computed(() => new Map((this.formats.hasValue() ? this.formats.value() : []).map((f) => [f.id, f.name])));

  protected readonly gamesByGeneration = computed(() => {
    const byGen = new Map<number, GameVersion[]>();
    for (const g of this.games()) byGen.set(g.generation, [...(byGen.get(g.generation) ?? []), g]);
    return [...byGen].map(([generation, games]) => ({ generation, games }));
  });

  protected readonly visible = computed(() =>
    groupTeams(
      filterTeams(this.teams(), this.query(), this.folderId()),
      (key) => this.gameNames().get(key) ?? key,
      (id) => this.formatNames().get(id) ?? id,
    ),
  );

  protected readonly folderCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const t of this.teams()) if (t.folderId) counts.set(t.folderId, (counts.get(t.folderId) ?? 0) + 1);
    return counts;
  });

  protected readonly currentFolder = computed(() => this.folders().find((f) => f.id === this.folderId()) ?? null);

  async ngOnInit(): Promise<void> {
    await this.run('Saved teams could not be loaded.', () => this.refresh());
    // the game picker still works for competitive teams if game data fails
    try {
      this.games.set(playthroughGames(await this.gameData.getVersions()));
    } catch {
      this.error.set('The game list could not be loaded. Normal run teams can still be saved without a game.');
    }
    // sprites for the racks; without them the tubes show names instead
    try {
      const pokemon = await this.gameData.getPokemon();
      this.sprites.set(new Map(pokemon.flatMap((p) => (p.showdown && p.sprite !== null ? [[toID(p.showdown), p.sprite] as const] : []))));
    } catch (err) {
      console.error(err);
    }
  }

  protected spriteOf(species: string): number | null {
    return this.sprites().get(toID(species)) ?? null;
  }

  protected memberAt(team: Team, slot: number): TeamMember | undefined {
    return team.members.find((m) => m.slot === slot);
  }

  // ---------- new team ----------

  protected openNewTeam(): void {
    this.draftName.set('');
    this.draftFormat.set('gen9ou'); // showdown's most played format
    this.draftGame.set('');
    this.importing.set(false);
    this.creating.set(true);
  }

  // ---------- showdown import ----------

  protected openImport(): void {
    this.importText.set('');
    this.importName.set('');
    this.importProblems.set([]);
    this.importedId.set(null);
    this.creating.set(false);
    this.importing.set(true);
  }

  // showdown text always becomes a competitive team; it can be copied to another mode later
  protected async importTeam(): Promise<void> {
    const sets = parseShowdown(this.importText());
    this.importedId.set(null);
    if (!sets.length) {
      this.importProblems.set(['No Pokémon were found. Paste a team exported from Showdown, one Pokémon per paragraph.']);
      return;
    }
    this.importBusy.set(true);
    await this.run('The team could not be imported.', async () => {
      const team = createTeam({
        id: crypto.randomUUID(),
        name: this.importName() || 'Imported team',
        mode: 'competitive',
        format: this.importFormat(),
        game: null,
        folderId: this.folderId(),
        now: Date.now(),
      });
      const { members, problems } = toMembers(sets, await this.lookupFor(teamGeneration(team, [])));
      this.importProblems.set(problems);
      if (!members.length) return; // nothing worth saving; the problems say why
      await this.repo.saveTeam({ ...team, members });
      if (!problems.length) {
        await this.router.navigate(['/team', team.id, 'sheet']); // the plan opens the sheet right after an import
        return;
      }
      this.importedId.set(team.id);
      await this.refresh();
    });
    this.importBusy.set(false);
  }

  protected startRun(): void {
    void this.router.navigate(['/nuzlocke']);
  }

  protected async saveNewTeam(): Promise<void> {
    const team = createTeam({
      id: crypto.randomUUID(),
      name: this.draftName(),
      mode: this.draftMode(),
      format: this.draftFormat(),
      game: this.draftGame() || null,
      folderId: this.folderId(),
      now: Date.now(),
    });
    await this.run('The team could not be saved.', async () => {
      await this.repo.saveTeam(team);
      this.creating.set(false);
      await this.refresh();
    });
  }

  // ---------- backup and restore ----------

  protected async backUp(): Promise<void> {
    await this.run('The backup could not be saved.', async () => {
      const date = new Date().toISOString().slice(0, 10);
      const text = exportBackup(this.teams(), this.folders(), this.games());
      if (await this.files.saveFile(`PokeLab backup ${date}.txt`, text, BACKUP_FILES)) {
        this.notice.set({ text: `Saved a backup of ${this.teams().length} teams.`, problems: [] });
      }
    });
  }

  // opens a backup or a .team file. teams are added as new ones, so nothing saved is overwritten
  protected async openFile(): Promise<void> {
    await this.run('The file could not be opened.', async () => {
      const text = await this.files.openText(OPEN_FILES);
      if (text === null) return;
      const backup = parseBackup(text);
      if (!backup.length) {
        this.notice.set({ text: 'No teams were found in that file. Open a Showdown backup or a .team file.', problems: [] });
        return;
      }

      const folderIds = new Map(this.folders().map((f) => [f.name, f.id]));
      const problems: string[] = [];
      const now = Date.now();
      for (const entry of backup) {
        let folderId = entry.folder ? (folderIds.get(entry.folder) ?? null) : null;
        if (entry.folder && !folderId) {
          folderId = crypto.randomUUID();
          await this.repo.saveFolder({ id: folderId, name: entry.folder });
          folderIds.set(entry.folder, folderId);
        }
        const team = createTeam({ ...entry, id: crypto.randomUUID(), folderId, now });
        const result = toMembers(entry.sets, await this.lookupFor(teamGeneration(team, this.games())));
        problems.push(...result.problems.map((p) => `${team.name}: ${p}`));
        await this.repo.saveTeam({ ...team, members: result.members });
      }
      await this.refresh();
      this.notice.set({ text: `Added ${backup.length} ${backup.length === 1 ? 'team' : 'teams'} from the file.`, problems });
    });
  }

  // name checks for imports, one per generation. species must be in the bundled dex so they have sprites
  private readonly lookups = new Map<number, Promise<NameLookup>>();
  private lookupFor(gen: number): Promise<NameLookup> {
    let lookup = this.lookups.get(gen);
    if (!lookup) {
      lookup = this.gameData.getPokemon().then((pokemon) =>
        this.showdown.nameLookup(gen, new Set(pokemon.flatMap((p) => (p.showdown ? [toID(p.showdown)] : [])))),
      );
      lookup.catch(() => this.lookups.delete(gen)); // a failed load can be retried
      this.lookups.set(gen, lookup);
    }
    return lookup;
  }

  // ---------- row actions ----------

  protected startRename(team: Team): void {
    this.renameText.set(team.name);
    this.renamingId.set(team.id);
    setTimeout(() => document.getElementById(`rename-${team.id}`)?.focus()); // after the input renders
  }

  protected cancelRename(team: Team): void {
    this.renameText.set(team.name);
    this.renamingId.set(null);
  }

  protected async saveRename(team: Team): Promise<void> {
    if (this.renamingId() !== team.id) return; // enter already saved, this is the blur that follows
    const name = this.renameText().trim();
    this.renamingId.set(null);
    if (!name || name === team.name) return;
    await this.run('The new name could not be saved.', () => this.update({ ...team, name }));
  }

  protected async duplicate(team: Team): Promise<void> {
    await this.run('The team could not be duplicated.', async () => {
      await this.repo.saveTeam(duplicateTeam(team, crypto.randomUUID(), Date.now()));
      await this.refresh();
    });
  }

  protected async moveToFolder(team: Team, folderId: string): Promise<void> {
    await this.run('The team could not be moved.', () => this.update({ ...team, folderId: folderId || null }));
  }

  protected async confirmDelete(team: Team): Promise<void> {
    this.confirmDeleteId.set(null);
    await this.run('The team could not be deleted.', async () => {
      await this.repo.deleteTeam(team.id);
      await this.refresh();
    });
  }

  // ---------- folders ----------

  protected startFolder(): void {
    this.addingFolder.set(true);
    setTimeout(() => document.getElementById('new-folder')?.focus());
  }

  protected cancelFolder(): void {
    this.folderName.set(''); // so the blur that follows saves nothing
    this.addingFolder.set(false);
  }

  protected async saveFolder(): Promise<void> {
    const name = this.folderName().trim();
    this.addingFolder.set(false);
    this.folderName.set('');
    if (!name) return;
    await this.run(`The folder "${name}" could not be created. Folder names must be unique.`, async () => {
      const folder = { id: crypto.randomUUID(), name };
      await this.repo.saveFolder(folder);
      await this.refresh();
      this.folderId.set(folder.id);
    });
  }

  protected async deleteFolder(folder: Folder): Promise<void> {
    await this.run('The folder could not be deleted.', async () => {
      await this.repo.deleteFolder(folder.id);
      this.folderId.set(null);
      await this.refresh();
    });
  }

  // ---------- helpers ----------

  private async update(team: Team): Promise<void> {
    await this.repo.saveTeam({ ...team, updatedAt: Date.now() });
    await this.refresh();
  }

  private async refresh(): Promise<void> {
    const [teams, folders] = await Promise.all([this.repo.listTeams(), this.repo.listFolders()]);
    this.teams.set(teams.filter((t) => !t.runId)); // a run's party lives under Nuzlocke, deleting it here would break the run
    this.folders.set(folders);
  }

  // runs a repository action and shows a plain message instead of failing silently
  private async run(message: string, action: () => Promise<void>): Promise<void> {
    try {
      this.error.set(null);
      await action();
    } catch (err) {
      console.error(err);
      this.error.set(message);
    }
  }
}
