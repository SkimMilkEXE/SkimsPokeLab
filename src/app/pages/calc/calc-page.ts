import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  applyPreset, CalcField, CalcLib, calcKnows, calcMoves, CalcSide, calcSpeed, Screens, SPREAD_PRESETS, SpreadPreset, Terrain, TERRAINS,
  Weather, WEATHERS,
} from '../../core/calc';
import { DexPokemon } from '../../core/dex';
import { formatEvs, newMember } from '../../core/members';
import { Team, TeamMember } from '../../core/models';
import { toID } from '../../core/names';
import { HackPatch } from '../../core/rom-hacks';
import { GameVersion, teamGeneration } from '../../core/team-list';
import { UsageSource } from '../../core/usage';
import { TeamRepository } from '../../data/team-repository';
import { AutoBuildService } from '../../services/auto-build.service';
import { CalcService } from '../../services/calc.service';
import { GameDataService } from '../../services/game-data.service';
import { AbilityOption, ItemOption, ShowdownService } from '../../services/showdown.service';
import { Sprite } from '../../shared/sprite/sprite';
import { TypeChip } from '../../shared/type-chip/type-chip';
import { DexPicker } from '../dex/dex-picker';
import { ItemPicker } from '../editor/item-picker';
import { Icon } from '../../shared/icon/icon';

interface Opponent {
  member: TeamMember; // the typical build, before a spread preset
  entry: DexPokemon;
  source: UsageSource | null; // null: built by the simple rules
}

const NO_SCREENS: Screens = { reflect: false, lightScreen: false };

// damage calc: one of your members against any pokemon, both directions, with showdown's own numbers
@Component({
  selector: 'app-calc-page',
  imports: [Icon, RouterLink, Sprite, TypeChip, DexPicker, ItemPicker],
  templateUrl: './calc-page.html',
  styleUrl: './calc-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalcPage implements OnInit {
  private readonly repo = inject(TeamRepository);
  private readonly gameData = inject(GameDataService);
  private readonly showdown = inject(ShowdownService);
  private readonly builder = inject(AutoBuildService);
  private readonly calc = inject(CalcService);
  private readonly route = inject(ActivatedRoute).snapshot;
  protected readonly teamId = this.route.paramMap.get('id') ?? '';

  protected readonly presets = SPREAD_PRESETS;
  protected readonly weathers = WEATHERS;
  protected readonly terrains = TERRAINS;
  protected readonly formatEvs = formatEvs;

  protected readonly team = signal<Team | null>(null);
  protected readonly state = signal<'loading' | 'missing' | 'ready'>('loading');
  protected readonly error = signal<string | null>(null);
  protected readonly pokemon = signal<DexPokemon[]>([]);
  private readonly games = signal<GameVersion[]>([]);
  private readonly patch = signal<HackPatch | null>(null); // rom hack changes, null for normal games
  private readonly lib = signal<CalcLib | null>(null);
  protected readonly doubles = signal(false);

  // your side
  protected readonly mineSlot = signal<number | null>(null);
  protected readonly mineTera = signal(false);
  protected readonly mineScreens = signal<Screens>(NO_SCREENS);

  // their side
  protected readonly opponent = signal<Opponent | null>(null);
  protected readonly preset = signal<SpreadPreset>('set');
  protected readonly oppItem = signal<string | null>(null);
  protected readonly oppAbility = signal<string | null>(null);
  protected readonly oppLevel = signal(100);
  protected readonly theirTera = signal(false);
  protected readonly theirScreens = signal<Screens>(NO_SCREENS);
  protected readonly oppAbilities = signal<AbilityOption[]>([]);
  protected readonly oppItems = signal<ItemOption[]>([]);
  protected readonly picking = signal<'opponent' | 'item' | null>(null);
  protected readonly building = signal(false);

  // field
  protected readonly weather = signal<Weather | null>(null);
  protected readonly terrain = signal<Terrain | null>(null);
  protected readonly crit = signal(false);

  protected readonly gen = computed(() => {
    const team = this.team();
    return team ? teamGeneration(team, this.games()) : 9;
  });
  protected readonly hasTera = computed(() => this.gen() >= 9);
  protected readonly hasPresets = computed(() => this.gen() >= 3); // gen 1-2 sets always use max stat experience

  private readonly byShowdownId = computed(
    () => new Map(this.pokemon().flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  );
  protected entryOf(species: string): DexPokemon | null {
    return this.byShowdownId().get(toID(species)) ?? null;
  }

  protected readonly members = computed(() => [...(this.team()?.members ?? [])].sort((a, b) => a.slot - b.slot));
  protected readonly mine = computed(() => this.members().find((m) => m.slot === this.mineSlot()) ?? null);

  // the opponent as calculated: typical build, then the preset, item, ability and level on top
  protected readonly theirs = computed(() => {
    const opp = this.opponent();
    if (!opp) return null;
    return { ...applyPreset(opp.member, this.preset()), item: this.oppItem(), ability: this.oppAbility(), level: this.oppLevel() };
  });

  private readonly field = computed((): CalcField => ({
    weather: this.weather(), terrain: this.terrain(), doubles: this.doubles(), crit: this.crit(),
  }));

  private readonly sides = computed(() => {
    const mine = this.mine();
    const theirs = this.theirs();
    if (!mine || !theirs) return null;
    return {
      mine: { member: mine, tera: this.mineTera(), screens: this.mineScreens(), patch: this.patch() } as CalcSide,
      theirs: { member: theirs, tera: this.theirTera(), screens: this.theirScreens(), patch: this.patch() } as CalcSide,
    };
  });

  // both directions plus who moves first. a pokemon the calc doesn't know gets a message, not a crash
  protected readonly results = computed(() => {
    const lib = this.lib();
    const sides = this.sides();
    if (!lib || !sides) return null;
    const gen = this.gen();
    const unknown = [sides.mine.member.species, sides.theirs.member.species].filter((s) => !calcKnows(lib, gen, s));
    if (unknown.length) return { unknown, mine: [], theirs: [], speed: null };
    const field = this.field();
    return {
      unknown,
      mine: calcMoves(lib, gen, sides.mine, sides.theirs, field),
      theirs: calcMoves(lib, gen, sides.theirs, sides.mine, field),
      speed: { mine: calcSpeed(lib, gen, sides.mine), theirs: calcSpeed(lib, gen, sides.theirs) },
    };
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
    this.mineSlot.set(this.members()[0]?.slot ?? null);
    this.oppLevel.set(newMember(0, '', null, team.mode).level);

    try {
      const [pokemon, versions, lib, doubles, patch] = await Promise.all([
        this.gameData.getPokemon(team.game), this.gameData.getVersions(), this.calc.load(),
        team.mode === 'competitive' ? this.showdown.isDoubles(team.format) : Promise.resolve(false),
        this.gameData.getPatch(team.game),
      ]);
      this.patch.set(patch);
      this.pokemon.set(pokemon);
      this.games.set(versions);
      this.lib.set(lib);
      this.doubles.set(!!doubles);
    } catch (err) {
      console.error(err);
      this.error.set('The damage calculator or Pokédex data could not be loaded.');
      return;
    }
    // opened from the threat check: start with that opponent
    const opponent = this.entryOf(this.route.queryParamMap.get('opponent') ?? '');
    if (opponent) await this.pickOpponent(opponent);
  }

  // the opponent starts as its typical build: the most common set from usage stats, or the simple rules
  protected async pickOpponent(entry: DexPokemon): Promise<void> {
    const team = this.team();
    this.picking.set(null);
    if (!team || !entry.showdown) return;
    this.building.set(true);
    try {
      this.error.set(null);
      const gen = this.gen();
      const start = { ...newMember(0, entry.showdown, entry.abilities[0]?.name ?? null, team.mode), level: this.oppLevel() };
      const format = team.mode === 'competitive' ? team.format : null;
      const [built, abilities, items] = await Promise.all([
        this.builder.build(start, entry, team, gen), this.showdown.abilities(entry.showdown, gen), this.showdown.items(gen, entry.showdown, format),
      ]);
      this.opponent.set({ member: built.member, entry, source: built.source });
      this.oppItem.set(built.member.item);
      this.oppAbility.set(built.member.ability);
      this.oppAbilities.set(abilities);
      this.oppItems.set(items);
      this.preset.set('set');
      this.theirTera.set(false);
    } catch (err) {
      console.error(err);
      this.error.set(`A set for ${entry.showdown} couldn't be built because Showdown's data could not be loaded.`);
    } finally {
      this.building.set(false);
    }
  }

  protected setLevel(input: HTMLInputElement): void {
    const level = Math.min(100, Math.max(1, Math.round(Number(input.value)) || 1));
    input.value = String(level);
    this.oppLevel.set(level);
  }

  // select values are plain strings, so they're matched back to the known lists
  protected setPreset(value: string): void {
    this.preset.set(SPREAD_PRESETS.find((p) => p.key === value)?.key ?? 'set');
  }
  protected setWeather(value: string): void {
    this.weather.set(WEATHERS.find((w) => w === value) ?? null);
  }
  protected setTerrain(value: string): void {
    this.terrain.set(TERRAINS.find((t) => t === value) ?? null);
  }

  protected toggleScreen(side: 'mine' | 'theirs', screen: keyof Screens): void {
    (side === 'mine' ? this.mineScreens : this.theirScreens).update((s) => ({ ...s, [screen]: !s[screen] }));
  }

  // the hp bar: where the damage range falls, capped at the full bar
  protected barStyle(min: number, max: number): string {
    const from = Math.min(min, 100);
    return `--from: ${from}%; --to: ${Math.min(max, 100)}%`;
  }
}
