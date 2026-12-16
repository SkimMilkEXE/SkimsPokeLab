import { inject, Injectable } from '@angular/core';
import { DexPokemon } from '../core/dex';
import { dlcVersions, GameVersion } from '../core/team-list';
import { CatchInfo, Encounter, ExclusiveMark, familyOf, versionExclusives, whereToCatch } from '../core/encounters';
import { nextEvolutions } from '../core/evolutions';
import { GameDataService } from './game-data.service';

export interface EvolutionStep {
  from: DexPokemon;
  into: DexPokemon;
  how: string[]; // "Level 36", "Use a Thunder Stone"
}

export interface CatchRow extends Encounter {
  methodName: string; // "Walking in tall grass or a cave"
  conditionNames: string[]; // "At night", "Start a max raid with a difficulty of 1 star."
}

// normal run helpers that read a game's data: version exclusives, where to catch it and how it evolves
@Injectable({ providedIn: 'root' })
export class RunService {
  private readonly gameData = inject(GameDataService);

  // mark for each pokemon in a two-version game ("Only in Ruby", "Sapphire only"); null when the game has no
  // partner version or either version lacks encounter data
  async exclusives(game: string): Promise<((p: DexPokemon) => ExclusiveMark | null) | null> {
    const [versions, pokemon, evolutions] = await Promise.all([
      this.gameData.getVersions(), this.gameData.getPokemon(), this.gameData.getEvolutions(),
    ]);
    const mine = versions.find((v) => v.key === game);
    const partner = versions.find((v) => v.versionGroup === mine?.versionGroup && v.key !== game);
    if (!mine || !partner) return null;
    const [ours, theirs] = await Promise.all([this.encounters(versions, mine.key), this.encounters(versions, partner.key)]);
    const speciesById = new Map(pokemon.map((p) => [p.id, p.speciesId]));
    const family = familyOf(evolutions);
    const marks = versionExclusives({ name: mine.name, rows: ours }, { name: partner.name, rows: theirs }, (id) => speciesById.get(id) ?? null, family);
    return marks.size ? (p) => marks.get(family(p.speciesId)) ?? null : null;
  }

  // where to catch `entry` in one version, or the earlier stage to catch and evolve
  async whereToCatch(game: string, entry: DexPokemon): Promise<{ via: DexPokemon | null; rows: CatchRow[]; hasData: boolean }> {
    const versions = await this.gameData.getVersions();
    const [rows, pokemon, evolutions, methods, conditions] = await Promise.all([
      this.encounters(versions, game), this.gameData.getPokemon(), this.gameData.getEvolutions(),
      this.gameData.getEncounterMethods(), this.gameData.getEncounterConditions(),
    ]);
    const defaults = new Map(pokemon.filter((p) => p.isDefault).map((p) => [p.speciesId, p]));
    const found: CatchInfo = whereToCatch(rows, entry.id, entry.speciesId, evolutions, (s) => defaults.get(s)?.id ?? s);
    return {
      via: found.via === null ? null : (defaults.get(found.via) ?? null),
      rows: found.rows.map((r) => ({
        ...r, methodName: methods[r.method] ?? r.method, conditionNames: (r.conditions ?? []).map((c) => conditions[c] ?? c),
      })),
      hasData: rows.length > 0,
    };
  }

  // every evolution still ahead of `entry` in one version, in chain order (charmander: charmeleon, then charizard)
  async evolutions(game: string, entry: DexPokemon): Promise<EvolutionStep[]> {
    const [versions, pokemon, dexes, rows] = await Promise.all([
      this.gameData.getVersions(), this.gameData.getPokemon(), this.gameData.getDexes(), this.gameData.getEvolutions(),
    ]);
    const version = versions.find((v) => v.key === game);
    if (!version) return [];
    const groups = [...new Set(versions.map((v) => v.versionGroup))]; // games.json lists versions in release order
    const byKey = new Map(pokemon.map((p) => [p.key, p]));
    const defaults = new Map(pokemon.filter((p) => p.isDefault).map((p) => [p.speciesId, p]));
    const ctx = {
      groupOrder: (g: string) => groups.indexOf(g),
      gameGroup: version.versionGroup,
      gameRegions: new Set(dexes.filter((d) => version.pokedexes.includes(d.key)).map((d) => d.region ?? '')),
      isForm: (key: string) => byKey.has(key),
      speciesName: (id: number) => defaults.get(id)?.name ?? `#${id}`,
    };

    const steps: EvolutionStep[] = [];
    const walk = (from: DexPokemon) => {
      for (const next of nextEvolutions(rows, from.speciesId, from.key, from.isDefault, ctx)) {
        const into = next.target.form ? byKey.get(next.target.form) : defaults.get(next.target.species);
        if (!into || steps.some((s) => s.into === into)) continue;
        steps.push({ from, into, how: next.how });
        walk(into);
      }
    };
    walk(entry);
    return steps;
  }

  // a version's encounters plus its dlc's
  private async encounters(versions: GameVersion[], key: string) {
    const keys = [key, ...dlcVersions(versions, key).map((v) => v.key)];
    return (await Promise.all(keys.map((k) => this.gameData.getEncounters(k)))).flat();
  }
}
