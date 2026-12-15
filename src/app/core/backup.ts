import { Folder, Team, TeamMode } from './models';
import { exportTeam, parseShowdown, ShowdownSet } from './showdown-text';
import { GameVersion, teamGeneration } from './team-list';

// showdown's backup format: "=== [gen9ou] Folder/Name ===" then the team's text, one block per team.
// a .team file is the same thing with one team in it.
// normal run teams write "[gen3-normal-emerald]": showdown format ids never have a hyphen, so it can't clash
// with a real format, and showdown still imports the file (as an unknown gen 3 format)

const NORMAL_FORMAT = /^gen(\d+)-normal(?:-(.+))?$/;

function formatTag(team: Team, games: GameVersion[]): string {
  if (team.mode === 'competitive') return team.format ?? '';
  return `gen${teamGeneration(team, games)}-normal${team.game ? `-${team.game}` : ''}`;
}

export function exportBackup(teams: Team[], folders: Folder[], games: GameVersion[]): string {
  const folderNames = new Map(folders.map((f) => [f.id, f.name]));
  return teams
    .map((team) => {
      const tag = formatTag(team, games);
      const folder = team.folderId ? folderNames.get(team.folderId) : undefined;
      const header = `=== ${tag ? `[${tag}] ` : ''}${folder ? `${folder}/` : ''}${team.name} ===`;
      return team.members.length ? `${header}\n\n${exportTeam(team.members)}` : `${header}\n`;
    })
    .join('\n');
}

// one team read back from a backup, before its names are checked
export interface BackupTeam {
  name: string;
  folder: string | null;
  mode: TeamMode;
  format: string | null;
  game: string | null;
  sets: ShowdownSet[];
}

// "[gen9ou] Folder/Name" -> its parts
function parseHeader(header: string): Omit<BackupTeam, 'sets'> {
  let rest = header.trim();
  let tag = '';
  if (rest.startsWith('[') && rest.includes(']')) {
    tag = rest.slice(1, rest.indexOf(']')).trim();
    rest = rest.slice(rest.indexOf(']') + 1).trim();
  }
  // shortcut: a folder name with "/" in it splits wrongly; showdown forbids "/" in folder names anyway
  const slash = rest.indexOf('/');
  const folder = slash === -1 ? null : rest.slice(0, slash).trim() || null;
  const name = (slash === -1 ? rest : rest.slice(slash + 1)).trim() || 'Untitled team';

  const normal = NORMAL_FORMAT.exec(tag);
  if (normal) return { name, folder, mode: 'normal', format: null, game: normal[2] ?? null };
  return { name, folder, mode: 'competitive', format: tag || null, game: null };
}

// text without any header is a plain showdown export, read as one unnamed competitive team
export function parseBackup(text: string): BackupTeam[] {
  const teams: BackupTeam[] = [];
  let header: string | null = null;
  let lines: string[] = [];

  const finish = () => {
    const sets = parseShowdown(lines.join('\n'));
    if (header !== null) teams.push({ ...parseHeader(header), sets });
    else if (sets.length) teams.push({ ...parseHeader(''), name: 'Imported team', sets });
    lines = [];
  };

  for (const line of text.split(/\r?\n/)) {
    const match = /^===\s*(.*?)\s*===\s*$/.exec(line.trim());
    if (match) {
      finish();
      header = match[1];
    } else {
      lines.push(line);
    }
  }
  finish();
  return teams;
}

// "Kanto run.team": a file name that's safe on windows, macos and linux
export function teamFileName(name: string): string {
  return `${name.replace(/[<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').trim() || 'team'}.team`;
}
