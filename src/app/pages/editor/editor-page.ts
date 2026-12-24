import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { DexList, DexPokemon, inGame, TYPES } from '../../core/dex';
import { problemsByMember } from '../../core/legality';
import { changeSpecies, removeMember, setMember } from '../../core/members';
import { Team, TeamMember } from '../../core/models';
import { toID } from '../../core/names';
import {
  calcStat, calcStats, clampLevel, evTotal, findNature, MAX_EV, MAX_EV_TOTAL, MAX_IV, NATURES, setEv, setIv, STAT_KEYS, STAT_PRESETS,
  StatKey, StatPreset,
} from '../../core/stats';
import { STAT_LABELS } from '../../core/members';
import { GameVersion, playthroughGames, teamGeneration } from '../../core/team-list';
import { TeamRepository } from '../../data/team-repository';
import { AutoBuildService } from '../../services/auto-build.service';
import { GameDataService } from '../../services/game-data.service';
import { AbilityOption, ItemOption, MoveOption, ShowdownService } from '../../services/showdown.service';
import { Sprite } from '../../shared/sprite/sprite';
import { HEX_MAX, StatHexagon } from '../../shared/stat-hexagon/stat-hexagon';
import { TypeChip } from '../../shared/type-chip/type-chip';
import { DexPicker } from '../dex/dex-picker';
import { ItemPicker } from './item-picker';
import { MovePicker } from './move-picker';
import { CatchPanel } from './catch-panel';
import { UsagePanel } from './usage-panel';
import { Icon } from '../../shared/icon/icon';

const MOVE_SLOTS = [0, 1, 2, 3];
const HEX_ORDER: StatKey[] = ['hp', 'atk', 'def', 'spe', 'spd', 'spa'];

// one team member in depth: identity, ability, nature, item, moves and stats
@Component({
  selector: 'app-editor-page',
  imports: [Icon, RouterLink, Sprite, StatHexagon, TypeChip, DexPicker, MovePicker, ItemPicker, UsagePanel, CatchPanel],
  templateUrl: './editor-page.html',
  styleUrl: './editor-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorPage {
  private readonly repo = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly showdown = inject(ShowdownService);
  private readonly builder = inject(AutoBuildService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly teamId = this.route.snapshot.paramMap.get('id') ?? '';
  // the same page stays open when switching member tabs, so the slot comes from the live route
  protected readonly slot = toSignal(this.route.paramMap.pipe(map((p) => Number(p.get('slot')))), {
    initialValue: Number(this.route.snapshot.paramMap.get('slot')),
  });

  protected readonly moveSlots = MOVE_SLOTS;
  protected readonly statLabels = STAT_LABELS;
  protected readonly natures = NATURES;
  protected readonly presets = STAT_PRESETS;
  protected readonly teraTypes = [...TYPES, 'stellar'];
  protected readonly maxEv = MAX_EV;
  protected readonly maxIv = MAX_IV;

  protected readonly team = signal<Team | null>(null);
  protected readonly state = signal<'loading' | 'missing' | 'ready'>('loading');
  protected readonly error = signal<string | null>(null);

  protected readonly pokemon = signal<DexPokemon[]>([]);
  private readonly dexes = signal<DexList[]>([]);
  private readonly games = signal<GameVersion[]>([]);

  protected readonly moves = signal<MoveOption[]>([]);
  protected readonly movesGen = signal<number | null>(null);
  protected readonly movesGame = signal<string | null>(null); // a playthrough game's own move list was used
  protected readonly abilities = signal<AbilityOption[]>([]);
  protected readonly items = signal<ItemOption[]>([]);
  protected readonly showdownState = signal<'loading' | 'ready' | 'failed'>('loading');

  protected readonly showAdvanced = signal(false);
  protected readonly movePickerSlot = signal<number | null>(null);
  protected readonly changingSpecies = signal(false);
  protected readonly pickingItem = signal(false);
  protected readonly confirmRemove = signal(false);
  protected readonly confirmAutoBuild = signal(false);
  protected readonly building = signal(false);
  protected readonly buildNote = signal<{ slot: number; text: string } | null>(null);

  protected readonly member = computed(() => this.team()?.members.find((m) => m.slot === this.slot()) ?? null);

  private readonly byShowdownId = computed(
    () => new Map(this.pokemon().flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  );
  protected entryFor(member: TeamMember): DexPokemon | null {
    return this.byShowdownId().get(toID(member.species)) ?? null;
  }
  protected readonly entry = computed(() => {
    const member = this.member();
    return member ? this.entryFor(member) : null;
  });

  protected readonly gen = computed(() => {
    const team = this.team();
    return team ? teamGeneration(team, this.games()) : 9;
  });
  // evs, ivs and tera are competitive details; a playthrough shows them only on request
  protected readonly advanced = computed(() => this.team()?.mode === 'competitive' || this.showAdvanced());
  protected readonly showTera = computed(() => this.advanced() && this.gen() === 9);

  protected readonly nature = computed(() => findNature(this.member()?.nature ?? null));
  protected readonly stats = computed(() => {
    const member = this.member();
    const entry = this.entry();
    if (!member || !entry) return null;
    return calcStats(entry.stats, member.ivs, member.evs, member.level, this.nature(), entry.key === 'shedinja');
  });
  protected readonly statRows = computed(() => {
    const stats = this.stats();
    const entry = this.entry();
    return stats && entry ? STAT_KEYS.map((key) => ({ key, base: entry.stats[key], final: stats[key] })) : null;
  });
  // final stats for the hexagon, clockwise from the top with speed at the bottom like the games' summary screen.
  // each one is drawn against a base-200 stat with full evs at this level, so evs and nature move the points
  protected readonly hexStats = computed(() => {
    const rows = this.statRows();
    const level = this.member()?.level ?? 100;
    if (!rows) return [];
    return HEX_ORDER.map((key) => {
      const row = rows.find((r) => r.key === key)!;
      return { label: STAT_LABELS[key], value: row.final, max: calcStat(key, HEX_MAX, MAX_IV, MAX_EV, level, null) };
    });
  });
  protected readonly evsLeft = computed(() => MAX_EV_TOTAL - evTotal(this.member()?.evs ?? { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }));

  private readonly moveById = computed(() => new Map(this.moves().map((m) => [m.id, m])));
  // moves in the other slots; the slot being edited may keep or re-pick its own move
  protected otherMoves(index: number): string[] {
    return (this.member()?.moves ?? []).filter((_, i) => i !== index);
  }

  protected moveInfo(name: string | undefined): MoveOption | null {
    return name ? (this.moveById().get(toID(name)) ?? null) : null;
  }
  protected readonly abilityDesc = computed(() => this.abilities().find((a) => a.name === this.member()?.ability)?.desc ?? null);
  protected readonly itemDesc = computed(() => this.items().find((i) => i.name === this.member()?.item)?.desc ?? null);

  protected readonly movesNote = computed(() => {
    const used = this.movesGen();
    const team = this.team();
    const game = this.games().find((g) => g.key === team?.game);
    if (this.movesGame()) return `Moves as learned in ${this.movesGame()}.`;
    if (used !== null && used !== this.gen()) return `${this.member()?.species} isn't in Gen ${this.gen()} games, so its Gen ${used} moves are shown.`;
    if (team?.mode !== 'competitive' && game) return `There's no ${game.name} move list for ${this.member()?.species}, so all Gen ${this.gen()} moves are shown.`;
    return null;
  });

  protected readonly runGame = computed(() => this.games().find((g) => g.key === this.team()?.game) ?? null);

  // same picker limits as the team screen
  protected readonly allowed = computed(() => {
    const team = this.team();
    const game = this.games().find((g) => g.key === team?.game);
    return team?.mode === 'normal' && game && !game.hack ? inGame(this.dexes(), game.pokedexes) : null; // hacks aren't limited, see team page
  });

  constructor() {
    void this.load();

    effect(() => {
      const key = this.showdownKey();
      if (key) untracked(() => this.loadShowdown(key));
    });

    effect(() => {
      const team = this.team();
      if (team?.mode === 'competitive') untracked(() => this.checkLegality(team));
    });
  }

  // reload move pool and abilities only when the species, generation or format changes, not on every edit.
  // a competitive format adds the moves its validator allows from older games
  private readonly showdownKey = computed(() => {
    const member = this.member();
    const format = this.team()?.mode === 'competitive' ? (this.team()?.format ?? null) : null;
    const game = this.team()?.mode === 'competitive' ? null : (this.team()?.game ?? null);
    return member ? JSON.stringify([member.species, this.gen(), format, game, this.entry()?.id ?? null]) : null;
  });

  // this member's problems from showdown's validator; null when there's no check to show
  protected readonly legality = signal<{ format: string; problems: string[] } | null>(null);
  private legalityRun = 0;

  private async checkLegality(team: Team): Promise<void> {
    const run = ++this.legalityRun;
    try {
      const check = await this.showdown.validate(team.format, team.members);
      if (run !== this.legalityRun) return; // a newer check took over
      this.legality.set(check && {
        format: check.format,
        problems: problemsByMember(check.problems, team.members).bySlot.get(this.slot()) ?? [],
      });
    } catch (err) {
      console.error(err);
      if (run === this.legalityRun) this.legality.set(null);
    }
  }

  private async load(): Promise<void> {
    try {
      const team = await this.repo.getTeam(this.teamId);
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
      this.error.set('Pokédex data could not be loaded, so sprites and base stats are unavailable.');
    }
  }

  private async loadShowdown(key: string): Promise<void> {
    const [species, gen, format] = JSON.parse(key) as [string, number, string | null];
    const team = this.team();
    if (!team) return;
    this.showdownState.set('loading');
    try {
      const [pool, abilities, items] = await Promise.all([
        this.builder.movePool(species, this.entry(), team, gen), this.showdown.abilities(species, gen), this.showdown.items(gen, species, format),
      ]);
      if (this.showdownKey() !== key) return; // a newer request took over
      this.moves.set(pool.moves);
      this.movesGen.set(pool.gen);
      this.movesGame.set(pool.game);
      this.abilities.set(abilities);
      this.items.set(items);
      this.showdownState.set('ready');
    } catch (err) {
      console.error(err);
      this.showdownState.set('failed');
    }
  }

  // ---------- edits ----------

  // every edit saves straight away, so closing the app never loses work
  protected async update(patch: Partial<TeamMember>): Promise<void> {
    const team = this.team();
    const member = this.member();
    if (!team || !member) return;
    await this.save(setMember(team, { ...member, ...patch }));
  }

  // shows a change without saving (ev sliders while dragging); the slider's change event saves
  protected preview(patch: Partial<TeamMember>): void {
    const team = this.team();
    const member = this.member();
    if (team && member) this.team.set(setMember(team, { ...member, ...patch }));
  }

  protected setNickname(input: HTMLInputElement): Promise<void> {
    return this.update({ nickname: input.value.trim() || null });
  }

  protected setLevel(input: HTMLInputElement): Promise<void> {
    const level = clampLevel(Number(input.value));
    input.value = String(level);
    return this.update({ level });
  }

  protected pickItem(name: string | null): Promise<void> {
    this.pickingItem.set(false);
    return this.update({ item: name });
  }

  protected setEv(stat: StatKey, value: number, save: boolean): void {
    const member = this.member();
    if (!member) return;
    const evs = setEv(member.evs, stat, value);
    if (save) void this.update({ evs });
    else this.preview({ evs });
  }

  protected setIv(stat: StatKey, input: HTMLInputElement): Promise<void> {
    const member = this.member();
    if (!member) return Promise.resolve();
    const ivs = setIv(member.ivs, stat, Number(input.value));
    input.value = String(ivs[stat]);
    return this.update({ ivs });
  }

  protected applyPreset(preset: StatPreset): Promise<void> {
    const member = this.member();
    return member ? this.update(preset.apply(member.evs, member.ivs)) : Promise.resolve();
  }

  protected async pickMove(name: string | null): Promise<void> {
    const member = this.member();
    const index = this.movePickerSlot();
    this.movePickerSlot.set(null);
    if (!member || index === null) return;
    const moves = [...member.moves];
    if (name === null) moves.splice(index, 1);
    else moves[Math.min(index, moves.length)] = name; // fill the next free slot, never leave a gap
    await this.update({ moves });
  }

  protected async pickSpecies(entry: DexPokemon): Promise<void> {
    const member = this.member();
    this.changingSpecies.set(false);
    if (!member || !entry.showdown) return;
    const team = this.team();
    if (team) await this.save(setMember(team, changeSpecies(member, entry.showdown, entry.abilities[0]?.name ?? null)));
  }

  // a member with moves already asks first, since auto-build replaces the set
  protected autoBuildClick(): Promise<void> {
    if (this.member()?.moves.length) {
      this.confirmAutoBuild.set(true);
      return Promise.resolve();
    }
    return this.autoBuild();
  }

  protected async autoBuild(): Promise<void> {
    const team = this.team();
    const member = this.member();
    const entry = this.entry();
    this.confirmAutoBuild.set(false);
    if (!team || !member || !entry) return;
    this.building.set(true);
    try {
      const { member: built, source } = await this.builder.build(member, entry, team, this.gen());
      if (!built.moves.length) {
        this.error.set(team.mode === 'competitive'
          ? `${member.species} has no damaging moves to pick from.`
          : `${member.species} knows no damaging level-up moves by level ${member.level}. Raise its level or pick moves by hand.`);
        return;
      }
      await this.save(setMember(team, built));
      // say where the set came from, so it can be trusted (or not)
      const text = source
        ? `Filled with the most common set from Smogon usage stats: ${source.format}, ${source.month}, ${source.cutoff}+ rating.`
        : team.mode === 'competitive'
          ? 'Built with simple rules: there are no usage stats (or too few teams) for this Pokémon in this format.'
          : 'Built with simple rules: level-up moves it knows by now, and a nature for its stronger attacking stat.';
      this.buildNote.set({ slot: member.slot, text });
    } catch (err) {
      console.error(err);
      this.error.set('Auto-build failed because Showdown\'s data could not be loaded.');
    } finally {
      this.building.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const team = this.team();
    this.confirmRemove.set(false);
    if (!team) return;
    await this.save(removeMember(team, this.slot()));
    await this.router.navigate(['/team', this.teamId]);
  }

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
