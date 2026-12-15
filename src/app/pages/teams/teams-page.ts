import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Folder, Team, TeamMember, TeamMode } from '../../core/models';
import { toID } from '../../core/names';
import { parseShowdown, toMembers } from '../../core/showdown-text';
import {
  createTeam, duplicateTeam, filterTeams, GameVersion, groupTeams, MODES, playthroughGames, teamGeneration,
} from '../../core/team-list';
import { TeamRepository } from '../../data/team-repository';
import { GameDataService } from '../../services/game-data.service';
import { ShowdownService } from '../../services/showdown.service';

const SLOTS = [0, 1, 2, 3, 4, 5];

@Component({
  selector: 'app-teams-page',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './teams-page.html',
  styleUrl: './teams-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamsPage implements OnInit {
  private readonly repo = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly showdown = inject(ShowdownService);
  private readonly router = inject(Router);

  protected readonly modes = MODES;
  protected readonly slots = SLOTS;

  protected readonly teams = signal<Team[]>([]);
  protected readonly folders = signal<Folder[]>([]);
  protected readonly games = signal<GameVersion[]>([]);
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

  // new folder input
  protected readonly addingFolder = signal(false);
  protected readonly folderName = signal('');

  private readonly gameNames = computed(() => new Map(this.games().map((g) => [g.key, g.name])));

  protected readonly gamesByGeneration = computed(() => {
    const byGen = new Map<number, GameVersion[]>();
    for (const g of this.games()) byGen.set(g.generation, [...(byGen.get(g.generation) ?? []), g]);
    return [...byGen].map(([generation, games]) => ({ generation, games }));
  });

  protected readonly visible = computed(() =>
    groupTeams(filterTeams(this.teams(), this.query(), this.folderId()), (key) => this.gameNames().get(key) ?? key),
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
  }

  protected memberAt(team: Team, slot: number): TeamMember | undefined {
    return team.members.find((m) => m.slot === slot);
  }

  // ---------- new team ----------

  protected openNewTeam(): void {
    this.draftName.set('');
    this.draftFormat.set('');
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
      const known = new Set((await this.gameData.getPokemon()).flatMap((p) => (p.showdown ? [toID(p.showdown)] : [])));
      const lookup = await this.showdown.nameLookup(teamGeneration(team, []), known);
      const { members, problems } = toMembers(sets, lookup);
      this.importProblems.set(problems);
      if (!members.length) return; // nothing worth saving; the problems say why
      await this.repo.saveTeam({ ...team, members });
      if (!problems.length) {
        await this.router.navigate(['/team', team.id]);
        return;
      }
      this.importedId.set(team.id);
      await this.refresh();
    });
    this.importBusy.set(false);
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
    this.teams.set(teams);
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
