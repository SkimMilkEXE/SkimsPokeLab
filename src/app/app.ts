import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { isTauri } from '@tauri-apps/api/core';
import { filter, map } from 'rxjs';
import { buildNav, teamIdFromUrl } from './core/nav-menu';
import { TeamRepository } from './data/team-repository';
import { StatsUpdateService } from './services/stats-update.service';
import { UpdateService } from './services/update.service';
import { Icon } from './shared/icon/icon';
import { IconName } from './shared/icon/icons';

// icons for the app bar's menus and their items, by label
const NAV_ICONS: Record<string, IconName> = {
  Team: 'users', Tools: 'sliders', Overview: 'users', 'Team sheet': 'file', Analysis: 'target', 'Damage calc': 'bolt', 'Threat check': 'radar', 'Type chart': 'chart', 'Coverage calc': 'target',
};

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly makerSite = 'https://skimmilkexe.dev';

  // in the desktop app a link would load the site inside the app window, so hand it to the browser instead
  protected async openMakerSite(event: MouseEvent): Promise<void> {
    if (!isTauri()) return; // plain browser: the link opens a new tab
    event.preventDefault();
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(this.makerSite);
  }

  private readonly router = inject(Router);
  private readonly teams = inject(TeamRepository);
  protected readonly updates = inject(UpdateService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  // the open team's mode decides which tools show; loaded once per team id
  private readonly openTeam = resource({
    params: () => teamIdFromUrl(this.url()) ?? undefined,
    loader: async ({ params: id }) => {
      const team = await this.teams.getTeam(id);
      return team ? { id: team.id, mode: team.mode, name: team.name } : null;
    },
  });

  protected readonly team = computed(() => (this.openTeam.hasValue() ? this.openTeam.value() : null));

  // the bar's color: the open team's mode, or nuzlocke on the run screens
  protected readonly barMode = computed(() => this.team()?.mode ?? (this.url().startsWith('/nuzlocke') ? 'nuzlocke' : null));
  protected readonly menus = computed(() => buildNav(this.team()));

  protected iconFor(label: string): IconName {
    return NAV_ICONS[label] ?? 'flask';
  }

  constructor() {
    void inject(StatsUpdateService).checkOnLaunch(); // runs in the background, never blocks startup
    this.updates.checkOnLaunch();
  }
}
