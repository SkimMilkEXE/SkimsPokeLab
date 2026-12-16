import { inject, Injectable } from '@angular/core';
import { DexPokemon } from '../core/dex';
import { dlcVersions, GameVersion } from '../core/team-list';
import { CatchInfo, Encounter, ExclusiveMark, familyOf, versionExclusives, whereToCatch } from '../core/encounters';
import { GameDataService } from './game-data.service';

export interface CatchRow extends Encounter {
  methodName: string; // "Walking in tall grass or a cave"
  conditionNames: string[]; // "At night", "Start a max raid with a difficulty of 1 star."
}

// normal run helpers that read a game's encounter data: version exclusives and where to catch it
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

  // a version's encounters plus its dlc's
  private async encounters(versions: GameVersion[], key: string) {
    const keys = [key, ...dlcVersions(versions, key).map((v) => v.key)];
    return (await Promise.all(keys.map((k) => this.gameData.getEncounters(k)))).flat();
  }
}
