import { ChangeDetectionStrategy, Component, computed, effect, inject, OnInit, resource, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { exportBackup, teamFileName } from '../../core/backup';
import { Boss } from '../../core/bosses';
import { DexList, DexPokemon, inGame } from '../../core/dex';
import { problemsByMember } from '../../core/legality';
import { changeSpecies, formatEvs, newMember, removeMember, setMember } from '../../core/members';
import { RunPokemon, RunRules, Team, TeamMember } from '../../core/models';
import { catchFromMember, caughtAs, joinParty, leaveParty, partyBlock } from '../../core/nuzlocke';
import { toID } from '../../core/names';
import { Suggestion, Swap } from '../../core/suggest';
import { teamIssues } from '../../core/team-issues';
import { UsageSource } from '../../core/usage';
import { exportTeam } from '../../core/showdown-text';
import { GameVersion, MODES, playthroughGames, teamGeneration } from '../../core/team-list';
import { RunRepository } from '../../data/run-repository';
import { TeamRepository } from '../../data/team-repository';
import { AutoBuildService } from '../../services/auto-build.service';
import { HelperService } from '../../services/helper.service';
import { RunHelper, RunService } from '../../services/run.service';
import { StatsUpdateService } from '../../services/stats-update.service';
import { FileService } from '../../services/file.service';
import { GameDataService } from '../../services/game-data.service';
import { ShowdownService } from '../../services/showdown.service';
import { FormatSelect } from '../../shared/format-select/format-select';
import { Icon } from '../../shared/icon/icon';
import { Sprite } from '../../shared/sprite/sprite';
import { TypeChip } from '../../shared/type-chip/type-chip';
import { DexPicker } from '../dex/dex-picker';
import { RunStore } from '../run/run-store';
import { BoxOption, BoxPicker } from './box-picker/box-picker';

const SLOTS = [0, 1, 2, 3, 4, 5];

type Legality =
  | { kind: 'no-format' | 'unknown' | 'failed' | 'no-members' }
  | { kind: 'legal'; format: string }
  | { kind: 'problems'; format: string; problems: string[] };
const MOVE_SLOTS = [0, 1, 2, 3];

type TeamAction = 'random' | 'build' | 'clear';

type Helper =
  | { kind: 'loading' | 'no-stats' | 'failed' }
  | { kind: 'ready'; source: UsageSource; suggestions: Suggestion[]; swaps: Swap[] };

const SHOWN_SUGGESTIONS = 8;
const SHOWN_ISSUES = 3;

// one team: six cards, name, format or game, and the pokedex picker for filling slots
@Component({
  selector: 'app-team-page',
  imports: [DatePipe, RouterLink, Sprite, TypeChip, DexPicker, BoxPicker, FormatSelect, Icon],
  providers: [RunStore], // a nuzlocke party's run: its box fills the slots
  templateUrl: './team-page.html',
  styleUrl: './team-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamPage implements OnInit {
  private readonly repo = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly files = inject(FileService);
  private readonly showdown = inject(ShowdownService);
  private readonly builder = inject(AutoBuildService);
  private readonly helper = inject(HelperService);
  private readonly run = inject(RunService);
  private readonly statsUpdates = inject(StatsUpdateService);
  private readonly runs = inject(RunRepository);
  private readonly runStore = inject(RunStore);
  private readonly teamId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly moveSlots = MOVE_SLOTS;
  protected readonly formatEvs = formatEvs;

  protected readonly team = signal<Team | null>(null);
  protected readonly state = signal<'loading' | 'missing' | 'ready'>('loading');
  protected readonly error = signal<string | null>(null);

  protected readonly pokemon = signal<DexPokemon[]>([]);
  private readonly dexes = signal<DexList[]>([]);
  protected readonly games = signal<GameVersion[]>([]);

  protected readonly showAdvanced = signal(false);
  protected readonly pickerSlot = signal<number | null>(null);
  protected readonly byHand = signal(false); // a run's party picked from the pokedex instead of its box
  private readonly runRules = signal<RunRules | null>(null);
  protected readonly confirmRemoveSlot = signal<number | null>(null);
  protected readonly showExport = signal(false);
  protected readonly copyStatus = signal('');
  protected readonly confirmAction = signal<TeamAction | null>(null);
  protected readonly busy = signal<TeamAction | null>(null);

  protected readonly exportText = computed(() => exportTeam(this.team()?.members ?? []));

  // showdown's validator, run after every change to a competitive team
  protected readonly legality = signal<Legality | null>(null);
  private legalityRun = 0;
  private readonly problemSlots = computed(() => {
    const check = this.legality();
    return check?.kind === 'problems' ? problemsByMember(check.problems, this.team()?.members ?? []).bySlot : new Map<number, string[]>();
  });
  protected problemCount(slot: number): number {
    return this.problemSlots().get(slot)?.length ?? 0;
  }

  // competitive helper: teammate suggestions from the format's usage stats, rerun after every change
  protected readonly helperState = signal<Helper | null>(null);
  protected readonly adding = signal<string | null>(null);
  private helperRun = 0;

  protected readonly mode = computed(() => MODES.find((m) => m.mode === this.team()?.mode) ?? MODES[0]);
  protected readonly showEvs = computed(() => this.team()?.mode === 'competitive' || this.showAdvanced());

  // members store showdown names, so look dex entries up by showdown id
  private readonly byShowdownId = computed(
    () => new Map(this.pokemon().flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  );

  protected readonly cards = computed(() => {
    const team = this.team();
    return SLOTS.map((slot) => {
      const member = team?.members.find((m) => m.slot === slot) ?? null;
      return { slot, member, entry: member ? (this.byShowdownId().get(toID(member.species)) ?? null) : null };
    });
  });

  protected readonly game = computed(() => this.games().find((g) => g.key === this.team()?.game) ?? null);

  // a nuzlocke party's choices: the run's living boxed catches, with why the rules stop any of them
  protected readonly boxOptions = computed<BoxOption[]>(() => {
    const rules = this.runRules();
    const all = this.runStore.caught();
    return this.runStore.current().filter((p) => p.status === 'box').map((p) => ({
      pokemon: p,
      sprite: this.byShowdownId().get(toID(p.species))?.sprite ?? null,
      caughtAs: caughtAs(p, this.runStore.encounters()),
      blocked: (rules ? this.runStore.soulLinkBlock(rules, p.id) : null) ?? partyBlock(p, all),
    }));
  });

  protected readonly memberCount = computed(() => this.team()?.members.length ?? 0);
  protected readonly slots = SLOTS;

  // sprites for the members an issue names
  protected readonly spriteByName = computed(
    () => new Map(this.cards().flatMap((c) => (c.member ? [[c.member.nickname || c.member.species, c.entry?.sprite ?? null] as const] : []))),
  );

  // the issue cards: type checks against the team's generation, worst first
  private readonly gen = computed(() => {
    const team = this.team();
    return team ? teamGeneration(team, this.games()) : undefined;
  });
  private readonly chart = resource({ params: () => this.gen(), loader: ({ params }) => this.showdown.typeChart(params) });
  protected readonly issues = computed(() => {
    const gen = this.gen();
    if (!this.chart.hasValue() || gen === undefined) return null;
    const members = this.cards().flatMap((c) =>
      c.member && c.entry ? [{ name: c.member.nickname || c.member.species, types: c.entry.types, ability: c.member.ability }] : [],
    );
    const all = teamIssues(this.chart.value(), members, gen);
    return { total: all.length, shown: all.slice(0, SHOWN_ISSUES), checked: members.length };
  });
  protected readonly chartFailed = computed(() => this.chart.status() === 'error');

  // the format's display name ("[Gen 9] OU"), or its id until showdown's list loads
  private readonly formats = resource({ loader: () => this.showdown.formats() });
  protected readonly formatName = computed(() => {
    const id = this.team()?.format ?? '';
    return (this.formats.hasValue() ? this.formats.value() : []).find((f) => f.id === id)?.name ?? id;
  });

  // a normal run's gym list with coverage, catch suggestions and balance check; 'none' when the game has no gym list yet
  protected readonly runHelper = signal<{ kind: 'loading' | 'none' | 'failed' } | { kind: 'ready'; helper: RunHelper } | null>(null);
  private runHelperRun = 0;
  private readonly spriteById = computed(() => new Map(this.pokemon().map((p) => [p.id, p.sprite])));

  // a normal run only picks from its game's pokedex; competitive legality comes with the format list later
  protected readonly allowed = computed(() => {
    const game = this.game();
    // shortcut: rom hacks add pokemon outside their base game's pokedex, so they aren't limited; build a list from their encounters if wanted
    return this.team()?.mode === 'normal' && game && !game.hack ? inGame(this.dexes(), game.pokedexes) : null;
  });

  protected readonly pickerNote = computed(() => {
    const game = this.game();
    return this.allowed() && game ? `Only Pokémon in ${game.name}'s Pokédex` : null;
  });

  constructor() {
    effect(() => {
      const team = this.team();
      if (team?.mode === 'competitive') untracked(() => this.checkLegality(team));
    });
    effect(() => {
      const team = this.team();
      const byId = this.byShowdownId();
      this.statsUpdates.imported(); // a new month reloads the suggestions
      untracked(() => this.suggest(team, byId));
    });
    effect(() => {
      const team = this.team();
      const game = this.game();
      const cards = this.cards(); // members with their dex entries, once the pokedex has loaded
      const loaded = this.pokemon().length > 0;
      untracked(() => this.loadRunHelper(team?.mode === 'normal' && loaded ? game : null, cards));
    });
  }

  private async loadRunHelper(game: GameVersion | null, cards: { member: TeamMember | null; entry: DexPokemon | null }[]): Promise<void> {
    const run = ++this.runHelperRun;
    if (!game) {
      this.runHelper.set(null);
      return;
    }
    if (!this.runHelper()) this.runHelper.set({ kind: 'loading' });
    let result: NonNullable<ReturnType<typeof this.runHelper>>;
    try {
      const members = cards.flatMap((c) => (c.member ? [{ member: c.member, entry: c.entry }] : []));
      const helper = await this.run.helper(game, members);
      result = helper ? { kind: 'ready', helper } : { kind: 'none' };
    } catch (err) {
      console.error(err);
      result = { kind: 'failed' };
    }
    if (run === this.runHelperRun) this.runHelper.set(result); // an older run finishing late is dropped
  }

  protected spriteFor(id: number): number | null {
    return this.spriteById().get(id) ?? null;
  }

  protected bossLabel(boss: Boss): string {
    if (boss.kind === 'elite-four') return 'Elite Four';
    if (boss.kind === 'champion') return 'Champion';
    return [boss.location, boss.badge].filter(Boolean).join(', ');
  }

  private async checkLegality(team: Team): Promise<void> {
    const run = ++this.legalityRun;
    let result: Legality;
    if (!team.format) result = { kind: 'no-format' };
    else {
      try {
        const check = await this.showdown.validate(team.format, team.members);
        if (!check) result = { kind: 'unknown' };
        else if (!team.members.length) result = { kind: 'no-members' };
        else result = check.problems.length ? { kind: 'problems', ...check } : { kind: 'legal', format: check.format };
      } catch (err) {
        console.error(err);
        result = { kind: 'failed' };
      }
    }
    if (run === this.legalityRun) this.legality.set(result); // an older check finishing late is dropped
  }

  private async suggest(team: Team | null, byId: Map<string, DexPokemon>): Promise<void> {
    const run = ++this.helperRun;
    if (team?.mode !== 'competitive' || !team.format || !byId.size) {
      this.helperState.set(null);
      return;
    }
    if (!this.helperState()) this.helperState.set({ kind: 'loading' });
    let result: Helper;
    try {
      const { gen, typesOf, members, chart } = await this.helperInput(team, byId);
      const [found, swaps] = await Promise.all([
        this.helper.suggestions(team.format, members, typesOf, chart, gen),
        members.length > 1 ? this.helper.swaps(team.format, members, typesOf, chart, gen) : Promise.resolve([]),
      ]);
      result = found
        ? { kind: 'ready', source: found.source, suggestions: found.suggestions.slice(0, SHOWN_SUGGESTIONS), swaps }
        : { kind: 'no-stats' };
    } catch (err) {
      console.error(err);
      result = { kind: 'failed' };
    }
    if (run === this.helperRun) this.helperState.set(result); // an older run finishing late is dropped
  }

  protected typeList(types: string[]): string {
    const names = types.map((t) => t.charAt(0).toUpperCase() + t.slice(1));
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  }

  protected spriteOf(species: string): number | null {
    return this.byShowdownId().get(toID(species))?.sprite ?? null;
  }

  private async helperInput(team: Team, byId: Map<string, DexPokemon>) {
    const gen = teamGeneration(team, this.games());
    const typesOf = (species: string) => byId.get(toID(species))?.types ?? null;
    const members = team.members.map((m) => ({
      name: m.nickname || m.species, species: m.species, types: typesOf(m.species) ?? [], ability: m.ability, item: m.item, moves: m.moves,
    }));
    return { gen, typesOf, members, chart: await this.showdown.typeChart(gen) };
  }

  // fills every empty slot, each with the top suggestion for the team as it stands after the one before
  protected readonly completeNote = signal<string | null>(null);
  protected async completeTeam(): Promise<void> {
    const team = this.team();
    const byId = this.byShowdownId();
    const empty = this.cards().filter((c) => !c.member).map((c) => c.slot);
    if (!team?.format || !empty.length) return;
    this.adding.set('team');
    this.completeNote.set(null);
    try {
      this.error.set(null);
      const { gen, typesOf, members, chart } = await this.helperInput(team, byId);
      const found = await this.helper.complete(team.format, members, typesOf, chart, gen, empty.length);
      const picks = (found?.picks ?? []).filter((p) => byId.get(toID(p.species))?.showdown);
      if (!picks.length) {
        this.error.set('Nothing could be added. There are no usage stats for this format, or no Pokémon with enough battles left.');
        return;
      }
      let updated = team;
      for (const [i, pick] of picks.entries()) {
        const entry = byId.get(toID(pick.species)) as DexPokemon;
        const member = newMember(empty[i], entry.showdown ?? '', entry.abilities[0]?.name ?? null, team.mode);
        updated = setMember(updated, (await this.builder.build(member, entry, updated, gen)).member);
      }
      await this.save(updated);
      this.completeNote.set(`Added ${picks.map((p) => p.species).join(', ')}, each the top suggestion after the one before, with its most common set.`);
    } catch (err) {
      console.error(err);
      this.error.set('The team could not be completed because the usage stats or Showdown\'s data failed to load.');
    } finally {
      this.adding.set(null);
    }
  }

  protected readonly firstEmptySlot = computed(() => this.cards().find((c) => !c.member)?.slot ?? null);

  // adds a suggestion to the first empty slot with its most common set
  protected async addSuggestion(species: string): Promise<void> {
    const team = this.team();
    const slot = this.firstEmptySlot();
    const entry = this.byShowdownId().get(toID(species));
    if (!team || slot === null || !entry?.showdown) {
      this.error.set(`${species} isn't in the bundled Pokédex, so it can't be added from here.`);
      return;
    }
    this.adding.set(species);
    try {
      this.error.set(null);
      const member = newMember(slot, entry.showdown, entry.abilities[0]?.name ?? null, team.mode);
      const built = await this.builder.build(member, entry, team, teamGeneration(team, this.games()));
      await this.save(setMember(team, built.member));
    } catch (err) {
      console.error(err);
      this.error.set(`${species} could not be added because Showdown's data could not be loaded.`);
    } finally {
      this.adding.set(null);
    }
  }

  // swaps a member for a suggested replacement with its most common set; asks first
  protected readonly confirmSwap = signal<number | null>(null);
  protected async applySwap(swap: Swap): Promise<void> {
    const team = this.team();
    const old = team?.members[swap.index];
    const entry = this.byShowdownId().get(toID(swap.replacement.species));
    this.confirmSwap.set(null);
    if (!team || !old || toID(old.species) !== toID(swap.out.species)) return; // the team changed since the suggestion
    if (!entry?.showdown) {
      this.error.set(`${swap.replacement.species} isn't in the bundled Pokédex, so it can't be swapped in from here.`);
      return;
    }
    this.adding.set(swap.replacement.species);
    try {
      this.error.set(null);
      const member = newMember(old.slot, entry.showdown, entry.abilities[0]?.name ?? null, team.mode);
      const built = await this.builder.build(member, entry, team, teamGeneration(team, this.games()));
      await this.save(setMember(team, built.member));
    } catch (err) {
      console.error(err);
      this.error.set(`${swap.replacement.species} could not be swapped in because Showdown's data could not be loaded.`);
    } finally {
      this.adding.set(null);
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      const team = await this.repo.getTeam(this.teamId);
      if (team?.runId) {
        const [run] = await Promise.all([this.runs.getRun(team.runId), this.runStore.load(team.runId)]);
        this.runRules.set(run?.rules ?? null);
      }
      this.team.set(team);
      this.state.set(team ? 'ready' : 'missing');
    } catch (err) {
      console.error(err);
      this.state.set('missing');
      this.error.set('This team could not be loaded.');
      return;
    }
    try {
      const [pokemon, dexes, versions] = await Promise.all([
        this.gameData.getPokemon(this.team()?.game), this.gameData.getDexes(), this.gameData.getVersions(),
      ]);
      this.pokemon.set(pokemon);
      this.dexes.set(dexes);
      this.games.set(playthroughGames(versions));
    } catch (err) {
      console.error(err);
      this.error.set('Pokédex data could not be loaded, so sprites and the Pokédex are unavailable.');
    }
  }

  // ---------- team fields ----------

  protected rename(input: HTMLInputElement): Promise<void> {
    const trimmed = input.value.trim();
    const team = this.team();
    if (!team) return Promise.resolve();
    if (!trimmed) {
      input.value = team.name; // a team always keeps a name
      return Promise.resolve();
    }
    return trimmed === team.name ? Promise.resolve() : this.save({ ...team, name: trimmed });
  }

  protected setFormat(format: string): Promise<void> {
    const team = this.team();
    const value = format.trim() || null;
    if (!team || value === team.format) return Promise.resolve();
    return this.save({ ...team, format: value });
  }

  protected setGame(game: string): Promise<void> {
    const team = this.team();
    return team ? this.save({ ...team, game: game || null }) : Promise.resolve();
  }

  // ---------- showdown export ----------

  protected toggleExport(): void {
    this.copyStatus.set('');
    this.showExport.update((open) => !open);
  }

  protected async copyExport(box: HTMLTextAreaElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.exportText());
      this.copyStatus.set('Copied. Paste it into Showdown\'s Import.');
    } catch {
      // no clipboard access: select the text so ctrl+c still works
      box.select();
      this.copyStatus.set('Copying was blocked. The text is selected, so press Ctrl+C.');
    }
  }

  // a .team file is a one-team showdown backup, so it keeps the mode and game and opens from My teams
  protected async saveFile(): Promise<void> {
    const team = this.team();
    if (!team) return;
    try {
      this.error.set(null);
      const text = exportBackup([team], [], this.games());
      await this.files.saveFile(teamFileName(team.name), text, [{ name: 'PokeLab team', extensions: ['team'] }]);
    } catch (err) {
      console.error(err);
      this.error.set('The team file could not be saved. Check the folder can be written to and try again.');
    }
  }

  // ---------- random team, auto-build, clear ----------

  // replacing a filled team asks first
  protected teamAction(action: TeamAction): Promise<void> {
    if (this.team()?.members.length) {
      this.confirmAction.set(action);
      return Promise.resolve();
    }
    return this.runAction(action);
  }

  protected async runAction(action: TeamAction): Promise<void> {
    const team = this.team();
    this.confirmAction.set(null);
    if (!team) return;
    if (action === 'clear') return this.save({ ...team, members: [] });

    this.busy.set(action);
    try {
      this.error.set(null);
      const gen = teamGeneration(team, this.games());
      const allowed = this.allowed();
      let members: TeamMember[];
      if (action === 'random') {
        members = await this.builder.randomTeam(team, allowed ? this.pokemon().filter(allowed) : this.pokemon(), gen);
        if (!members.length) {
          this.error.set('No Pokémon could be picked for this team.');
          return;
        }
      } else {
        members = [];
        for (const member of team.members) {
          const entry = this.byShowdownId().get(toID(member.species));
          members.push(entry ? (await this.builder.build(member, entry, team, gen)).member : member);
        }
      }
      await this.save({ ...team, members });
    } catch (err) {
      console.error(err);
      this.error.set(`${action === 'random' ? 'Random team' : 'Auto-build'} failed because Showdown's data could not be loaded.`);
    } finally {
      this.busy.set(null);
    }
  }

  // ---------- members ----------

  protected async pick(entry: DexPokemon): Promise<void> {
    const team = this.team();
    const slot = this.pickerSlot();
    if (!team || slot === null || !entry.showdown) return;
    const ability = entry.abilities[0]?.name ?? null;
    const existing = team.members.find((m) => m.slot === slot);
    const member = existing ? changeSpecies(existing, entry.showdown, ability) : newMember(slot, entry.showdown, ability, team.mode);
    this.pickerSlot.set(null);
    await this.save(setMember(team, member));
  }

  protected openSlot(slot: number): void {
    this.byHand.set(false);
    this.pickerSlot.set(slot);
  }

  // ---------- a nuzlocke party: members come from and go back to the run's box ----------

  protected async pickFromBox(pokemon: RunPokemon): Promise<void> {
    const slot = this.pickerSlot();
    this.pickerSlot.set(null);
    if (slot !== null) await this.addFromBox(pokemon, slot);
  }

  // joins the party in `slot`, or the first free slot (the side box panel)
  protected async addFromBox(pokemon: RunPokemon, slot?: number): Promise<void> {
    const team = this.team();
    if (!team) return;
    const result = joinParty(pokemon, this.runStore.caught(), team, slot);
    if (typeof result === 'string') return this.error.set(result);
    await this.moveCatch(result);
  }

  // boxes a member, keeping its set; one added by hand becomes a tracked catch, as on the run screen
  protected async boxMember(slot: number): Promise<void> {
    const team = this.team();
    const member = team?.members.find((m) => m.slot === slot);
    if (!team?.runId || !member) return;
    const pokemon = this.runStore.caught().find((p) => p.status === 'party' && p.partySlot === slot)
      ?? catchFromMember(member, team.runId, crypto.randomUUID(), Date.now());
    await this.moveCatch(leaveParty(pokemon, team, { status: 'box' }));
  }

  private async moveCatch(result: { pokemon: RunPokemon; team: Team }): Promise<void> {
    try {
      this.error.set(null);
      await this.runStore.move(result.pokemon, result.team);
      this.team.set(this.runStore.party());
    } catch (err) {
      console.error(err);
      this.error.set("That couldn't be saved. Open the run to see what's saved.");
    }
  }

  protected async remove(slot: number): Promise<void> {
    const team = this.team();
    this.confirmRemoveSlot.set(null);
    if (team) await this.save(removeMember(team, slot));
  }

  // every edit saves straight away, so closing the app never loses work
  private async save(team: Team): Promise<void> {
    const updated = { ...team, updatedAt: Date.now() };
    try {
      this.error.set(null);
      await this.repo.saveTeam(updated);
      this.team.set(updated);
    } catch (err) {
      console.error(err);
      this.error.set('The change could not be saved. Your last saved version is still shown.');
    }
  }
}
