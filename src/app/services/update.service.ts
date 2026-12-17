import { inject, Injectable, signal } from '@angular/core';
import { isTauri } from '@tauri-apps/api/core';
import type { Update } from '@tauri-apps/plugin-updater';
import { SettingsService } from './settings.service';

// app updates from github releases (plan 13.3). checks quietly on launch and never installs without a click.
// every edit is saved to sqlite as it's made, so nothing is lost when the installer closes the app
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly settings = inject(SettingsService);

  readonly available = signal<Update | null>(null);
  readonly progress = signal<number | null>(null); // 0-100 while downloading, null when the size isn't known
  readonly installing = signal(false);
  readonly error = signal<string | null>(null);
  readonly dismissed = signal(false); // "later" hides the banner until the next launch

  checkOnLaunch(): void {
    if (this.settings.value().checkUpdates) void this.check();
  }

  // true when it found an update. offline or github unreachable just means no update this time
  async check(): Promise<boolean> {
    if (!isTauri()) return false; // the browser build has nothing to update
    try {
      this.error.set(null);
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      this.available.set(update);
      this.dismissed.set(false);
      return !!update;
    } catch (err) {
      console.error(err);
      this.error.set('Could not check for updates. Check your internet connection and try again.');
      return false;
    }
  }

  async install(): Promise<void> {
    const update = this.available();
    if (!update || this.installing()) return;
    this.installing.set(true);
    this.error.set(null);
    try {
      let total = 0;
      let done = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0;
        if (event.event === 'Progress') {
          done += event.data.chunkLength;
          this.progress.set(total ? Math.round((done / total) * 100) : null);
        }
      });
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch (err) {
      console.error(err);
      this.error.set('The update could not be installed. Your teams are safe; try again later.');
      this.installing.set(false);
      this.progress.set(null);
    }
  }
}
