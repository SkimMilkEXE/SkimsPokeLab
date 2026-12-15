import { Injectable } from '@angular/core';
import { GameVersion } from '../core/team-list';

// bundled game data from src/assets/data (built by scripts/build-data.mjs)
@Injectable({ providedIn: 'root' })
export class GameDataService {
  private versions?: Promise<GameVersion[]>;

  // loaded once and shared
  getVersions(): Promise<GameVersion[]> {
    this.versions ??= fetch('assets/data/games.json')
      .then((res) => {
        if (!res.ok) throw new Error(`games.json failed to load (${res.status})`);
        return res.json() as Promise<{ versions: GameVersion[] }>;
      })
      .then((data) => data.versions)
      .catch((err: unknown) => {
        this.versions = undefined; // let the next call retry
        throw err;
      });
    return this.versions;
  }
}
