import { Injectable } from '@angular/core';
import { DexList, DexPokemon } from '../core/dex';
import { GameLearnsetFile } from '../core/learnsets';
import { GameVersion } from '../core/team-list';

// bundled game data from src/assets/data (built by scripts/build-data.mjs). each file loads once and is shared
@Injectable({ providedIn: 'root' })
export class GameDataService {
  private readonly files = new Map<string, Promise<unknown>>();

  getVersions(): Promise<GameVersion[]> {
    return this.load<{ versions: GameVersion[] }>('games.json').then((data) => data.versions);
  }

  getPokemon(): Promise<DexPokemon[]> {
    return this.load<DexPokemon[]>('pokemon.json');
  }

  getDexes(): Promise<DexList[]> {
    return this.load<DexList[]>('dexes.json');
  }

  // one game's learnsets (version group key, e.g. "emerald"); null when pokeapi has none for it
  getLearnset(versionGroup: string): Promise<GameLearnsetFile | null> {
    return this.load<GameLearnsetFile>(`learnsets/${versionGroup}.json`).catch(() => null);
  }

  private load<T>(file: string): Promise<T> {
    if (!this.files.has(file)) {
      const request = fetch(`assets/data/${file}`).then((res) => {
        if (!res.ok) throw new Error(`${file} failed to load (${res.status})`);
        return res.json();
      });
      request.catch(() => this.files.delete(file)); // let the next call retry
      this.files.set(file, request);
    }
    return this.files.get(file) as Promise<T>;
  }
}
