import { Injectable } from '@angular/core';
import { BossFile } from '../core/bosses';
import { DexList, DexPokemon } from '../core/dex';
import { Encounter } from '../core/encounters';
import { EvolutionRow } from '../core/evolutions';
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

  // encounter method key -> description ("walk" -> "Walking in tall grass or a cave")
  getEncounterMethods(): Promise<Record<string, string>> {
    return this.load<{ encounterMethods: Record<string, string> }>('games.json').then((data) => data.encounterMethods);
  }

  // encounter condition key -> description ("time-night" -> "At night")
  getEncounterConditions(): Promise<Record<string, string>> {
    return this.load<{ encounterConditions: Record<string, string> }>('games.json').then((data) => data.encounterConditions);
  }

  getEvolutions(): Promise<EvolutionRow[]> {
    return this.load<EvolutionRow[]>('evolutions.json');
  }

  // one version's encounters; empty when pokeapi has none for it (scarlet/violet, legends games...)
  getEncounters(version: string): Promise<Encounter[]> {
    return this.load<Encounter[]>(`encounters/${version}.json`).catch(() => []);
  }

  // one game's learnsets (version group key, e.g. "emerald"); null when pokeapi has none for it
  getLearnset(versionGroup: string): Promise<GameLearnsetFile | null> {
    return this.load<GameLearnsetFile>(`learnsets/${versionGroup}.json`).catch(() => null);
  }

  // a game's curated gyms, elite four and champion (data/games, copied to assets/games); null when not curated yet
  getBosses(versionGroup: string): Promise<BossFile | null> {
    return this.load<BossFile>(`../games/${versionGroup}/bosses.json`).catch(() => null);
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
