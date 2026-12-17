import { inject, Injectable, signal } from '@angular/core';
import { isTauri } from '@tauri-apps/api/core';
import { formatCutoffs, latestMonth, pickCutoff, UsageImport } from '../core/usage';
import { TeamRepository } from '../data/team-repository';
import { UsageRepository } from '../data/usage-repository';
import { SettingsService } from './settings.service';

const STATS_URL = 'https://www.smogon.com/stats/';
const USER_AGENT = "SkimsPokeLab/0.1 (+https://github.com/SkimMilkEXE/SkimsPokeLab)";
const CHECKED_KEY = 'pokelab.statsCheckedAt'; // { format: last check time }
const DAY_MS = 24 * 60 * 60 * 1000;

// keeps smogon usage stats current. smogon has no api, so: at most one check a day per format, on launch only, for formats
// the user has competitive teams in, and a month that's already saved is never downloaded again
@Injectable({ providedIn: 'root' })
export class StatsUpdateService {
  private readonly teams = inject(TeamRepository);
  private readonly usage = inject(UsageRepository);
  private readonly settings = inject(SettingsService);

  readonly status = signal<string | null>(null); // what's downloading right now
  readonly error = signal<string | null>(null);
  readonly imported = signal(0); // goes up after each import, so open panels reload

  async checkOnLaunch(): Promise<void> {
    await this.seedSnapshot();
    if (!isTauri()) return; // smogon blocks browser downloads, so the browser build only has the snapshot
    const checked = readChecked();
    try {
      // each format has its own day, so a team made today in a new format gets stats on the next launch
      const formats = [...new Set((await this.teams.listTeams())
        .flatMap((t) => (t.mode === 'competitive' && t.format ? [t.format] : [])))]
        .filter((format) => Date.now() - (checked[format] ?? 0) >= DAY_MS);
      if (!formats.length) return;

      const month = latestMonth(await this.get(''));
      if (!month) throw new Error('no months in the smogon stats listing');
      const listing = await this.get(`${month}/chaos/`);
      for (const format of formats) {
        // a month already saved at the chosen cutoff is never downloaded again; a changed cutoff setting fetches it once
        const latest = await this.usage.latestSource(format);
        const cutoff = pickCutoff(formatCutoffs(listing, format), this.settings.value().cutoff);
        if (cutoff !== null && !(latest?.month === month && latest.cutoff === cutoff)) { // smogon only has stats for ladder formats
          this.status.set(`Downloading ${format} usage stats for ${month}…`);
          const imp = await parseInWorker(await this.get(`${month}/chaos/${format}-${cutoff}.json`), month);
          await this.usage.saveImport(imp);
          this.imported.update((n) => n + 1);
        }
        checked[format] = Date.now();
        localStorage.setItem(CHECKED_KEY, JSON.stringify(checked)); // saved per format, so a later failure keeps earlier ones
      }
    } catch (err) {
      console.error(err);
      this.error.set('Usage stats could not be updated. The app will try again next time it starts.');
    } finally {
      this.status.set(null);
    }
  }

  // fills formats that have no stats yet from the snapshot bundled with the app (npm run build-stats), so the helper
  // works offline on first launch. a newer month from the check below replaces it
  private async seedSnapshot(): Promise<void> {
    try {
      const index = await loadAsset<{ formats: string[] }>('index.json');
      for (const format of index.formats) {
        if (await this.usage.latestSource(format)) continue;
        await this.usage.saveImport(await loadAsset<UsageImport>(`${format}.json`));
        this.imported.update((n) => n + 1);
      }
    } catch (err) {
      console.error(err); // a missing snapshot only means the helper waits for the first download
    }
  }

  // when each format was last checked (settings screen)
  lastChecked(): Record<string, number> {
    return readChecked();
  }

  // forgets the daily checks, so the next launch checks every format again (never downloads on a click)
  checkAgainNextLaunch(): void {
    localStorage.removeItem(CHECKED_KEY);
  }

  // the http plugin sends the request from rust, so smogon's missing cors header doesn't matter
  private async get(path: string): Promise<string> {
    const { fetch } = await import('@tauri-apps/plugin-http');
    const res = await fetch(STATS_URL + path, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`${STATS_URL + path} answered ${res.status}`);
    return res.text();
  }
}

// older versions stored one number for every format; that reads as nothing checked yet
function readChecked(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CHECKED_KEY) ?? '{}');
    return value && typeof value === 'object' ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

async function loadAsset<T>(file: string): Promise<T> {
  const res = await fetch(`assets/data/usage/${file}`);
  if (!res.ok) throw new Error(`usage snapshot ${file} failed to load (${res.status})`);
  return res.json() as Promise<T>;
}

function parseInWorker(text: string, month: string): Promise<UsageImport> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/stats.worker', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ ok: true; imp: UsageImport } | { ok: false; error: string }>) => {
      worker.terminate();
      if (data.ok) resolve(data.imp);
      else reject(new Error(data.error));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    worker.postMessage({ text, month });
  });
}
