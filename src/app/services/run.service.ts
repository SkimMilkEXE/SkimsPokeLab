import { inject, Injectable } from '@angular/core';
import { DexPokemon } from '../core/dex';
import { dlcVersions, GameVersion } from '../core/team-list';
import { CatchInfo, Encounter, ExclusiveMark, familyOf, versionExclusives, whereToCatch } from '../core/encounters';
import { nextEvolutions } from '../core/evolutions';
import { Boss, BossFile } from '../core/bosses';
import { BOSS_PREP_RULES, BossPrepRequest, BossPrepResult, EncounterTip, PrepCandidate } from '../core/boss-prep';
import { gameMoves, levelUpMoves } from '../core/learnsets';
import { RunEncounter, RunPokemon, Team, TeamMember } from '../core/models';
import { newMember } from '../core/members';
import { runAreas, RunArea, starterSpecies, upcomingFinds } from '../core/nuzlocke';
import { toID } from '../core/names';
import { balanceCheck, catchSuggestions, CatchSuggestion, gapLines, gymCoverage, GymCoverage, RunMember } from '../core/run-helper';
import { runCalcWorker } from './calc-worker';
import { GameDataService } from './game-data.service';
import { ShowdownService } from './showdown.service';

export interface EvolutionStep {
  from: DexPokemon;
  into: DexPokemon;
  how: string[]; // "Level 36", "Use a Thunder Stone"
}

export interface RunHelper {
  bosses: BossFile;
  coverage: GymCoverage[]; // one per boss, same order
  gaps: string[];
  catches: CatchSuggestion[];
  balance: string[];
  catchSource: string; // "Emerald's wild encounters"
}

export interface CatchRow extends Encounter {
  methodName: string; // "Walking in tall grass or a cave"
  conditionNames: string[]; // "At night", "Start a max raid with a difficulty of 1 star."
}

// normal run helpers that read a game's data: version exclusives, where to catch it and how it evolves
@Injectable({ providedIn: 'root' })
export class RunService {
  private readonly gameData = inject(GameDataService);
  private readonly showdown = inject(ShowdownService);

  // mark for each pokemon in a two-version game ("Only in Ruby", "Sapphire only"); null when the game has no
  // partner version or either version lacks encounter data
  async exclusives(game: string): Promise<((p: DexPokemon) => ExclusiveMark | null) | null> {
    const [versions, pokemon, evolutions] = await Promise.all([
      this.gameData.getVersions(), this.gameData.getPokemon(game), this.gameData.getEvolutions(),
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
      this.encounters(versions, game), this.gameData.getPokemon(game), this.gameData.getEvolutions(),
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
      this.gameData.getVersions(), this.gameData.getPokemon(game), this.gameData.getDexes(), this.gameData.getEvolutions(),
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

  // the normal run helper for a team in one game; null when the game has no curated gym list
  async helper(game: GameVersion, members: { member: TeamMember; entry: DexPokemon | null }[]): Promise<RunHelper | null> {
    const bosses = await this.gameData.getBosses(game.versionGroup);
    if (!bosses) return null;
    const gen = game.generation;
    const versions = await this.gameData.getVersions();
    const [chart, moves, encounters, pokemon, evolutions, learnset] = await Promise.all([
      this.showdown.typeChart(gen),
      this.showdown.moveInfo(members.flatMap((m) => m.member.moves), gen, await this.gameData.getPatch(game.key)),
      this.encounters(versions, game.key),
      this.gameData.getPokemon(game.key),
      this.gameData.getEvolutions(),
      this.gameData.getLearnset(game.versionGroup),
    ]);

    const known = members.filter((m): m is { member: TeamMember; entry: DexPokemon } => m.entry !== null);
    const team: RunMember[] = known.map(({ member, entry }) => ({
      name: member.nickname || member.species,
      types: entry.types,
      ability: member.ability,
      attacks: member.moves.flatMap((move) => {
        const info = moves.get(move);
        return info && info.category !== 'Status' ? [{ move, type: info.type, category: info.category }] : [];
      }),
    }));

    const coverage = gymCoverage(team, bosses.bosses, chart, gen);
    const family = familyOf(evolutions);
    const byId = new Map(pokemon.map((p) => [p.id, p]));
    const catches = !team.length ? [] : catchSuggestions({
      bosses: bosses.bosses, coverage, encounters, chart, family,
      pokemonById: (id) => byId.get(id) ?? null,
      teamFamilies: new Set(known.map((m) => family(m.entry.speciesId))),
    });

    // hms in this game (older games only), and who on the team can learn each
    const hms = learnset
      ? Object.entries(learnset.machines).filter(([, label]) => label.startsWith('HM')).map(([index, label]) => {
        const move = learnset.moves[Number(index)];
        const learners = known.filter((m) => gameMoves(learnset, m.entry.id)?.some((g) => g.name === move)).map((m) => m.member.species);
        return { move, label, learners };
      }).sort((a, b) => a.label.localeCompare(b.label))
      : [];

    return {
      bosses, coverage, catches,
      gaps: team.length ? gapLines(bosses.bosses, coverage) : [],
      balance: balanceCheck(team, chart, gen, hms),
      catchSource: `${game.name}'s wild encounters`,
    };
  }

  // a nuzlocke run's areas, who can be found in each, and a showdown name -> evolution family lookup for the clauses
  async nuzlocke(game: string): Promise<{ areas: RunArea[]; byId: Map<number, DexPokemon>; family: (species: string) => string }> {
    const versions = await this.gameData.getVersions();
    const [rows, pokemon, evolutions, dexes] = await Promise.all([
      this.encounters(versions, game), this.gameData.getPokemon(game), this.gameData.getEvolutions(), this.gameData.getDexes(),
    ]);
    const chain = familyOf(evolutions);
    const regional = dexes.find((d) => d.key === versions.find((v) => v.key === game)?.pokedexes[0]);
    const defaults = new Map(pokemon.filter((p) => p.isDefault).map((p) => [p.speciesId, p.id]));
    const starters = starterSpecies(regional?.species ?? []).flatMap((s) => defaults.get(s) ?? []);
    const speciesOf = new Map(pokemon.flatMap((p) => (p.showdown ? [[toID(p.showdown), p.speciesId] as const] : [])));
    return {
      areas: runAreas(rows, starters),
      byId: new Map(pokemon.map((p) => [p.id, p])),
      family: (species) => {
        const id = speciesOf.get(toID(species));
        return id === undefined ? `name-${toID(species)}` : chain(id);
      },
    };
  }

  // nuzlocke boss prep: every living pokemon (party and box) scored against the boss's team in the calc worker.
  // null when the game or boss has no team data
  // `skip` holds catch ids the soul link rules make unusable (their pair is dead or broken)
  async bossPrep(gameKey: string, boss: Boss, cap: number | null, catches: RunPokemon[], party: Team | null, skip: ReadonlySet<string> = new Set()): Promise<BossPrepResult | null> {
    const setup = await this.prepSetup(gameKey, boss, cap);
    if (!setup) return null;
    const held = new Map(catches.filter((p) => p.status === 'party').map((p) => [p.partySlot, p.id]));
    const inParty = (party?.members ?? []).map((m) => setup.candidate(held.get(m.slot) ?? `slot-${m.slot}`, m));
    const boxed = catches.filter((p) => p.status === 'box').map((p) => {
      const set = p.set ?? newMember(0, p.species, null, 'nuzlocke');
      return setup.candidate(p.id, { ...set, species: p.species, nickname: p.nickname, level: p.level ?? set.level });
    });
    return runCalcWorker({ ...setup.request, candidates: [...inParty, ...boxed].filter((c): c is PrepCandidate => c !== null && !skip.has(c.id)) });
  }

  // encounter tips: the wild pokemon in the next unlogged areas that would do best against the boss, scored by the
  // same boss prep at the level cap with level-up moves. families you've caught are left out
  async encounterTips(gameKey: string, boss: Boss, cap: number | null, encounters: RunEncounter[], caught: RunPokemon[]): Promise<EncounterTip[] | null> {
    const [setup, found] = await Promise.all([this.prepSetup(gameKey, boss, cap), this.nuzlocke(gameKey)]);
    if (!setup) return null;
    const caughtFamilies = new Set(caught.map((p) => found.family(p.species)));
    const finds = upcomingFinds(found.areas, encounters, caughtFamilies, (id) => found.byId.get(id)?.showdown ?? null, found.family, BOSS_PREP_RULES.areasAhead);
    const areaOf = new Map(finds.map((f) => [f.species, f.area]));
    const candidates = finds
      .map((f) => setup.candidate(f.species, { ...newMember(0, f.species, null, 'nuzlocke'), level: 1 }))
      .filter((c): c is PrepCandidate => c !== null);
    if (!candidates.length) return [];
    const result = await runCalcWorker({ ...setup.request, candidates });
    return [...result.picks, ...result.others]
      .filter((p) => p.score > 0)
      .slice(0, BOSS_PREP_RULES.tips)
      .map((p) => ({ area: areaOf.get(p.id) ?? '', pick: { ...p, notes: [] } })); // every tip's moves are assumed; the panel says so once
  }

  // what boss prep and encounter tips share: the calc request without candidates, and a way to build one.
  // null when the game or boss has no team data
  private async prepSetup(gameKey: string, boss: Boss, cap: number | null) {
    const game = (await this.gameData.getVersions()).find((v) => v.key === gameKey);
    if (!game || !boss.team?.length) return null;
    const gen = game.generation;
    const [chart, pokemon, learnset, patch] = await Promise.all([
      this.showdown.typeChart(gen), this.gameData.getPokemon(gameKey), this.gameData.getLearnset(game.versionGroup),
      this.gameData.getPatch(gameKey),
    ]);
    // shortcut: types are today's (a gen 3 mr. mime counts as fairy); use per-generation types if estimates look off
    const byName = new Map(pokemon.flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : [])));

    // each one is calculated at the level cap (or its own level, if already over it), since you train up before the fight
    const candidate = (id: string, set: TeamMember): PrepCandidate | null => {
      const entry = byName.get(toID(set.species));
      if (!entry) return null;
      const member = { ...set, level: cap === null ? set.level : Math.max(set.level, cap) };
      const assumed = !member.moves.length && learnset ? levelUpMoves(learnset, entry.id, member.level) : [];
      return {
        id, name: member.nickname || member.species, types: entry.types, movesAssumed: assumed.length > 0,
        member: assumed.length ? { ...member, moves: assumed } : member,
      };
    };
    const request: Omit<BossPrepRequest, 'candidates'> = {
      kind: 'boss-prep', gen, boss: boss.name, cap, chart, patch,
      team: boss.team.map((p) => ({ ...p, types: byName.get(toID(p.species))?.types ?? [] })),
    };
    return { request, candidate };
  }

  // a version's encounters plus its dlc's
  private async encounters(versions: GameVersion[], key: string) {
    const keys = [key, ...dlcVersions(versions, key).map((v) => v.key)];
    return (await Promise.all(keys.map((k) => this.gameData.getEncounters(k)))).flat();
  }
}
