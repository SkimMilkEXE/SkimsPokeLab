import { Team, TeamMode } from './models';
import type { HackInfo } from './rom-hacks';

// list logic for the My teams screen: modes, game picker options, search, grouping, new and duplicate

export interface ModeInfo {
  mode: TeamMode;
  label: string;
  description: string;
  available: boolean;
}

export const MODES: ModeInfo[] = [
  { mode: 'competitive', label: 'Competitive', description: 'Showdown formats, EVs, IVs and legality', available: true },
  { mode: 'normal', label: 'Normal run', description: 'A playthrough team for one game', available: true },
  { mode: 'nuzlocke', label: 'Nuzlocke', description: 'Track a run and its level caps', available: true },
];

// the shape of a version in assets/data/games.json that the picker needs
export interface GameVersion {
  key: string;
  name: string;
  versionGroup: string;
  generation: number;
  pokedexes: string[];
  hack?: HackInfo; // set for rom hacks, which are built from a base game
}

// picker groups: official games by generation, then rom hacks
export function groupGames(versions: GameVersion[]): { label: string; games: GameVersion[] }[] {
  const groups = new Map<string, GameVersion[]>();
  for (const v of versions) {
    const label = v.hack ? 'ROM hacks' : `Generation ${v.generation}`;
    groups.set(label, [...(groups.get(label) ?? []), v]);
  }
  const hacks = groups.get('ROM hacks');
  groups.delete('ROM hacks');
  return [...groups, ...(hacks ? [['ROM hacks', hacks] as const] : [])].map(([label, games]) => ({ label, games }));
}

// dlc version groups: planned inside their base game, never picked on their own
const DLC_GROUPS = new Set(['the-isle-of-armor', 'the-crown-tundra', 'the-teal-mask', 'the-indigo-disk', 'mega-dimension']);

// japan-only releases, spin-offs without a dex, dlc and non-story games
const NOT_PLAYTHROUGHS = new Set(['red-green-japan', 'blue-japan', 'colosseum', 'xd', 'champions', ...DLC_GROUPS]);

// a version's dlc, which pokeapi keeps as versions of their own ("the-isle-of-armor-sword" for sword)
export function dlcVersions(versions: GameVersion[], key: string): GameVersion[] {
  return versions.filter((v) => DLC_GROUPS.has(v.versionGroup) && v.key.endsWith(`-${key}`));
}

export function playthroughGames(versions: GameVersion[]): GameVersion[] {
  return versions.filter((v) => v.pokedexes.length > 0 && !NOT_PLAYTHROUGHS.has(v.versionGroup));
}

// matches the team name or any member's species or nickname, case-insensitive. folderId null means all folders
export function filterTeams(teams: Team[], query: string, folderId: string | null): Team[] {
  const q = query.trim().toLowerCase();
  return teams.filter((team) => {
    if (folderId !== null && team.folderId !== folderId) return false;
    if (!q) return true;
    return (
      team.name.toLowerCase().includes(q) ||
      team.members.some((m) => m.species.toLowerCase().includes(q) || m.nickname?.toLowerCase().includes(q))
    );
  });
}

export interface ModeGroup {
  mode: ModeInfo;
  groups: { label: string; teams: Team[] }[];
}

// mode first (in MODES order), then format or game name, teams newest first. empty modes are left out
export function groupTeams(teams: Team[], gameName: (key: string) => string, formatName: (id: string) => string = (id) => id): ModeGroup[] {
  return MODES.map((mode) => {
    const byLabel = new Map<string, Team[]>();
    for (const team of teams.filter((t) => t.mode === mode.mode)) {
      const label = mode.mode === 'competitive'
        ? (team.format ? formatName(team.format) : 'No format')
        : team.game ? gameName(team.game) : 'No game';
      byLabel.set(label, [...(byLabel.get(label) ?? []), team]);
    }
    const groups = [...byLabel]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, list]) => ({ label, teams: list.sort((a, b) => b.updatedAt - a.updatedAt) }));
    return { mode, groups };
  }).filter((g) => g.groups.length > 0);
}

export interface NewTeamOptions {
  id: string;
  name: string;
  mode: TeamMode;
  format: string | null;
  game: string | null;
  folderId: string | null;
  now: number;
}

// an empty team. competitive teams keep a format and no game, the other modes the reverse
export function createTeam(o: NewTeamOptions): Team {
  const competitive = o.mode === 'competitive';
  return {
    id: o.id,
    name: o.name.trim() || 'Untitled team',
    mode: o.mode,
    format: competitive ? o.format?.trim() || null : null,
    game: competitive ? null : o.game,
    runId: null,
    folderId: o.folderId,
    createdAt: o.now,
    updatedAt: o.now,
    members: [],
  };
}

// the generation rules to use: from the showdown format id (gen9ou -> 9) or the run's game, newest when unset
export const LATEST_GEN = 9;
export function teamGeneration(team: Team, games: GameVersion[]): number {
  if (team.mode === 'competitive') {
    const match = /^gen(\d+)/.exec(team.format ?? '');
    return match ? Number(match[1]) : LATEST_GEN;
  }
  return games.find((g) => g.key === team.game)?.generation ?? LATEST_GEN;
}

export function duplicateTeam(team: Team, id: string, now: number): Team {
  return { ...structuredClone(team), id, name: `${team.name} (copy)`, createdAt: now, updatedAt: now };
}
