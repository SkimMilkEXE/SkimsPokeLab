import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, resource, signal } from '@angular/core';
import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { AppSettings, DEFAULT_SETTINGS, SETTING_LIMITS, Theme, WEIGHT_KEYS, WeightKey } from '../../core/settings';
import { CutoffChoice, UsageSource } from '../../core/usage';
import { TeamRepository } from '../../data/team-repository';
import { UsageRepository } from '../../data/usage-repository';
import { SettingsService } from '../../services/settings.service';
import { GameDataService } from '../../services/game-data.service';
import { ShowdownService } from '../../services/showdown.service';
import { StatsUpdateService } from '../../services/stats-update.service';
import { UpdateService } from '../../services/update.service';
import { Icon } from '../../shared/icon/icon';

interface SavedStats {
  format: string;
  source: UsageSource | null;
  checkedAt: number | null;
}

const CUTOFF_OPTIONS: { value: CutoffChoice; label: string; note: string }[] = [
  { value: 'second', label: 'Strong players (recommended)', note: "Smogon's second-highest rating cutoff, 1695 in OU and 1630 in most formats. Good players and still plenty of battles." },
  { value: 'highest', label: 'Top players only', note: 'The highest cutoff (1825 in OU, 1760 in most formats). Best play, but fewer battles, so more Pokémon fall below the minimum.' },
  { value: 'all', label: 'Every battle', note: 'Cutoff 0: every rated battle. The biggest sample, but it includes new and casual players.' },
];

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'system', label: 'Match Windows' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const WEIGHT_INFO: Record<WeightKey, { label: string; note: string }> = {
  synergy: { label: 'Teammate synergy', note: 'How often it is paired with your team, beyond its usual usage' },
  threats: { label: 'Threats answered', note: 'Top threats it checks that nobody on your team does' },
  roles: { label: 'Roles filled', note: 'Missing roles like hazards, removal or speed control' },
  types: { label: 'Type balance', note: "Shared weaknesses it resists, minus ones it's also weak to" },
  usage: { label: 'Usage', note: 'How popular it is in the format' },
};

const CREDITS: { name: string; use: string; url: string }[] = [
  { name: 'PokéAPI', use: 'Pokémon, Pokédex, evolution, encounter and learnset data, and sprites.', url: 'pokeapi.co' },
  { name: 'Pokémon Showdown (@pkmn/sim)', use: 'Format rules, legality checks, learnsets and Showdown text. MIT license.', url: 'github.com/pkmn/ps' },
  { name: '@smogon/calc', use: 'Damage calculations. MIT license.', url: 'github.com/smogon/damage-calc' },
  { name: 'Smogon', use: 'Monthly usage statistics for the competitive helpers.', url: 'smogon.com/stats' },
  { name: 'Pokémon Nuzlocke Tracker', use: 'Areas and species for Brilliant Diamond, Shining Pearl, Scarlet and Violet, and ROM hack data. BSD 3-Clause license, © 2021 Diego Ballesteros.', url: 'github.com/Bassel-T/nuzlocke.app' },
  { name: 'Nuzlocke University and Soullocke', use: 'The Soul Link rules, in their common community versions.', url: 'nuzlockeuniversity.ca' },
  { name: 'Pokémon Database', use: 'Gym leader, Elite Four and champion teams and levels.', url: 'pokemondb.net' },
  { name: 'Rubik and OpenDyslexic', use: 'Fonts, under the SIL Open Font License 1.1.', url: 'fontsource.org' },
];

// settings: appearance, usage stats cutoff and minimum sample, teammate suggestion weights, and the saved stats
@Component({
  selector: 'app-settings-page',
  imports: [Icon, DatePipe],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage implements OnInit {
  private readonly teams = inject(TeamRepository);
  private readonly usage = inject(UsageRepository);
  protected readonly settings = inject(SettingsService);
  protected readonly updates = inject(StatsUpdateService);
  protected readonly appUpdates = inject(UpdateService);

  protected readonly themeOptions = THEME_OPTIONS;
  protected readonly cutoffOptions = CUTOFF_OPTIONS;
  protected readonly weightKeys = WEIGHT_KEYS;
  protected readonly weightInfo = WEIGHT_INFO;
  protected readonly limits = SETTING_LIMITS;
  protected readonly defaults = DEFAULT_SETTINGS;
  protected readonly credits = CREDITS;
  protected readonly inApp = isTauri();

  protected readonly saved = signal<SavedStats[] | null>(null);
  protected readonly loadError = signal(false);
  protected readonly recheckNote = signal<string | null>(null);
  protected readonly version = signal<string | null>(null);
  protected readonly checking = signal(false);
  protected readonly upToDate = signal(false);

  // format display names ("[Gen 9] OU") for the saved stats table, ids until showdown's list loads
  private readonly showdown = inject(ShowdownService);
  private readonly formats = resource({ loader: () => this.showdown.formats() });

  // one credit per rom hack, straight from its manifest, so a new hack is credited without touching this page
  private readonly gameData = inject(GameDataService);
  protected readonly hackCredits = resource({
    loader: async () => (await this.gameData.getVersions()).flatMap((v) => (v.hack ? [{ name: v.name, ...v.hack }] : [])),
  });
  protected readonly shortUrl = (url: string) => url.replace(/^https:\/\//, '').replace(/^(github\.com\/[^/]+\/[^/]+).*$/, '$1').replace(/\/$/, '');

  protected formatName(id: string): string {
    return (this.formats.hasValue() ? this.formats.value() : []).find((f) => f.id === id)?.name ?? id;
  }

  async ngOnInit(): Promise<void> {
    if (this.inApp) void getVersion().then((v) => this.version.set(v));
    try {
      const formats = [...new Set((await this.teams.listTeams()).flatMap((t) => (t.mode === 'competitive' && t.format ? [t.format] : [])))].sort();
      const checked = this.updates.lastChecked();
      this.saved.set(await Promise.all(formats.map(async (format) => ({
        format, source: await this.usage.latestSource(format), checkedAt: checked[format] ?? null,
      }))));
    } catch (err) {
      console.error(err);
      this.loadError.set(true);
    }
  }

  protected setCutoff(cutoff: CutoffChoice): void {
    if (cutoff === this.settings.value().cutoff) return;
    this.settings.update({ cutoff });
    this.updates.checkAgainNextLaunch(); // the new cutoff is downloaded on the next launch, never on a click
    this.recheckNote.set('Stats at the new cutoff download the next time the app starts.');
  }

  protected setMinBattles(input: HTMLInputElement): void {
    const value = input.valueAsNumber;
    if (Number.isFinite(value)) this.settings.update({ minBattles: value });
    input.value = String(this.settings.value().minBattles); // shows the clamped value
  }

  protected setWeight(key: WeightKey, input: HTMLInputElement): void {
    const value = input.valueAsNumber;
    if (Number.isFinite(value)) this.settings.update({ weights: { ...this.settings.value().weights, [key]: value } });
  }

  // a click may check github for a new app version (only smogon is never fetched on a click)
  protected async checkForUpdate(): Promise<void> {
    this.checking.set(true);
    this.upToDate.set(false);
    const found = await this.appUpdates.check();
    this.upToDate.set(!found && !this.appUpdates.error());
    this.checking.set(false);
  }

  protected checkAgain(): void {
    this.updates.checkAgainNextLaunch();
    this.recheckNote.set('Every format will be checked for new stats the next time the app starts.');
  }

  protected weightsChanged(settings: AppSettings): boolean {
    return WEIGHT_KEYS.some((k) => settings.weights[k] !== DEFAULT_SETTINGS.weights[k]);
  }
}
