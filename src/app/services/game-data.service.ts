import { inject, Injectable, isDevMode } from '@angular/core';
import { BossFile } from '../core/bosses';
import { DexList, DexPokemon } from '../core/dex';
import { Encounter } from '../core/encounters';
import { EvolutionRow } from '../core/evolutions';
import { GameLearnsetFile } from '../core/learnsets';
import { toID } from '../core/names';
import {
  applyEncounters, applyLearnsets, applySpecies, buildPatch, EncounterOverrides, HackManifest, HackPatch, hackVersion, LearnsetOverrides,
  MoveOverrides, SpeciesOverrides, validateManifest,
} from '../core/rom-hacks';
import { GameVersion } from '../core/team-list';
import { ShowdownService } from './showdown.service';

// bundled game data from src/assets/data (built by scripts/build-data.mjs). each file loads once and is shared.
// rom hacks (data/games/<hack>/, listed in data/games/hacks.json) look like any other game here: their keys
// resolve to the base game's data with the hack's overrides applied
@Injectable({ providedIn: 'root' })
export class GameDataService {
  private readonly showdown = inject(ShowdownService);
  private readonly files = new Map<string, Promise<unknown>>();
  private hackList?: Promise<Map<string, { manifest: HackManifest; version: GameVersion }>>;
  private readonly applied = new Map<string, Promise<unknown>>();

  async getVersions(): Promise<GameVersion[]> {
    const [official, hacks] = await Promise.all([this.officialVersions(), this.hacks()]);
    return [...official, ...[...hacks.values()].map((h) => h.version)];
  }

  // every pokemon. with a rom hack's game key, its changed types, stats and abilities are applied
  async getPokemon(game?: string | null): Promise<DexPokemon[]> {
    const pokemon = await this.load<DexPokemon[]>('pokemon.json');
    const patch = game ? await this.getPatch(game) : null;
    return patch ? this.once(`${game}/pokemon`, async () => applySpecies(pokemon, patch)) : pokemon;
  }

  // a rom hack's species and move changes, for the calc and move info; null for official games or a hack without any
  async getPatch(game: string | null | undefined): Promise<HackPatch | null> {
    if (!game) return null;
    const hack = (await this.hacks()).get(game);
    const kinds = hack?.manifest.overrides ?? [];
    if (!hack || !(kinds.includes('species') || kinds.includes('moves'))) return null;
    return this.once(`${game}/patch`, async () => {
      const [species, moves, pokemon, names] = await Promise.all([
        kinds.includes('species') ? this.hackFile<SpeciesOverrides>(game, 'species') : null,
        kinds.includes('moves') ? this.hackFile<MoveOverrides>(game, 'moves') : null,
        this.load<DexPokemon[]>('pokemon.json'),
        this.showdown.nameLookup(hack.version.generation, new Set()),
      ]);
      const known = new Set(pokemon.flatMap((p) => (p.showdown ? [toID(p.showdown)] : [])));
      return this.report(game, buildPatch(species, moves, (n) => known.has(toID(n)), (n) => names.move(n) !== null));
    }).catch((e: unknown) => this.fallBack(game, e, null));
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
  async getEncounters(version: string): Promise<Encounter[]> {
    const hack = (await this.hacks()).get(version);
    if (!hack) return this.load<Encounter[]>(`encounters/${version}.json`).catch(() => []);
    const base = await this.getEncounters(hack.manifest.base);
    if (!hack.manifest.overrides.includes('encounters')) return base;
    return this.once(`${version}/encounters`, async () => {
      const [overrides, pokemonId] = await Promise.all([this.hackFile<EncounterOverrides>(version, 'encounters'), this.pokemonIds()]);
      return this.report(version, applyEncounters(base, overrides, pokemonId));
    }).catch((e: unknown) => this.fallBack(version, e, base));
  }

  // one game's learnsets (version group key, e.g. "emerald"); null when pokeapi has none for it
  async getLearnset(versionGroup: string): Promise<GameLearnsetFile | null> {
    const hack = (await this.hacks()).get(versionGroup);
    if (!hack) return this.load<GameLearnsetFile>(`learnsets/${versionGroup}.json`).catch(() => null);
    const base = await this.getLearnset(hack.version.hack!.baseGroup);
    if (!base || !hack.manifest.overrides.includes('learnsets')) return base;
    return this.once(`${versionGroup}/learnsets`, async () => {
      const [overrides, pokemonId, names] = await Promise.all([
        this.hackFile<LearnsetOverrides>(versionGroup, 'learnsets'),
        this.pokemonIds(),
        this.showdown.nameLookup(hack.version.generation, new Set()),
      ]);
      return this.report(versionGroup, applyLearnsets(base, overrides, pokemonId, (n) => names.move(n)));
    }).catch((e: unknown) => this.fallBack(versionGroup, e, base));
  }

  // a game's curated gyms, elite four and champion (data/games, copied to assets/games); null when not curated yet.
  // a hack's bosses are its own file only, never the base game's, since hacks change boss teams
  async getBosses(versionGroup: string): Promise<BossFile | null> {
    const hack = (await this.hacks()).get(versionGroup);
    if (hack && !hack.manifest.overrides.includes('bosses')) return null;
    return this.load<BossFile>(`../games/${versionGroup}/bosses.json`).catch(() => null);
  }

  private officialVersions(): Promise<GameVersion[]> {
    return this.load<{ versions: GameVersion[] }>('games.json').then((data) => data.versions);
  }

  // every hack named in hacks.json with a valid manifest. a broken one is skipped with a warning, never fatal
  private hacks(): Promise<Map<string, { manifest: HackManifest; version: GameVersion }>> {
    this.hackList ??= (async () => {
      const hacks = new Map<string, { manifest: HackManifest; version: GameVersion }>();
      const [official, list] = await Promise.all([
        this.officialVersions(),
        this.load<{ hacks: string[] }>('../games/hacks.json').catch(() => ({ hacks: [] })),
      ]);
      for (const folder of list.hacks ?? []) {
        const raw = await this.load<unknown>(`../games/${folder}/manifest.json`).catch(() => null);
        const result = validateManifest(raw, folder, official);
        if (!result.manifest) {
          console.warn(`rom hack skipped: ${result.error}`);
          continue;
        }
        if (result.manifest.devOnly && !isDevMode()) continue; // not cleared to ship yet
        const base = official.find((v) => v.key === result.manifest.base)!;
        hacks.set(folder, { manifest: result.manifest, version: hackVersion(result.manifest, base) });
      }
      return hacks;
    })();
    return this.hackList;
  }

  private hackFile<T>(hack: string, kind: string): Promise<T> {
    return this.load<T>(`../games/${hack}/${kind}.json`);
  }

  // showdown species name -> pokeapi pokemon id, for override files
  private async pokemonIds(): Promise<(species: string) => number | null> {
    const byName = new Map((await this.load<DexPokemon[]>('pokemon.json')).flatMap((p) => (p.showdown ? [[toID(p.showdown), p.id] as const] : [])));
    return (species) => byName.get(toID(species)) ?? null;
  }

  private report<T>(hack: string, result: { data: T; problems: string[] }): T {
    for (const problem of result.problems) console.warn(`rom hack ${hack}: ${problem}`);
    return result.data;
  }

  // a broken override file shows the base game's data instead of breaking the screen
  private fallBack<T>(hack: string, error: unknown, base: T): T {
    console.warn(`rom hack ${hack}: override file failed, using the base game's data`, error);
    return base;
  }

  // caches a merged result so overrides are applied once per session
  private once<T>(key: string, build: () => Promise<T>): Promise<T> {
    if (!this.applied.has(key)) {
      const request = build();
      request.catch(() => this.applied.delete(key));
      this.applied.set(key, request);
    }
    return this.applied.get(key) as Promise<T>;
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
