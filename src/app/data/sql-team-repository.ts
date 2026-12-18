import { Folder, StatTable, Team, TeamMember, TeamMode } from '../core/models';
import { SqlDb } from './migrations/migrations';
import { TeamRepository } from './team-repository';

interface TeamRow {
  id: string;
  name: string;
  mode: TeamMode;
  format: string | null;
  game: string | null;
  run_id: string | null;
  folder_id: string | null;
  created_at: number;
  updated_at: number;
}

interface MemberRow {
  team_id: string;
  slot: number;
  species: string;
  nickname: string | null;
  level: number;
  item: string | null;
  ability: string | null;
  nature: string | null;
  tera_type: string | null;
  moves: string;
  evs: string;
  ivs: string;
  shiny: number;
}

const MEMBER_COLUMNS = 13;

// sqlite-backed teams. db is a promise so the app can start before the file is open and migrated
export class SqlTeamRepository extends TeamRepository {
  constructor(private readonly db: Promise<SqlDb>) {
    super();
  }

  async listTeams(): Promise<Team[]> {
    const db = await this.db;
    const teams = await db.select<TeamRow[]>('SELECT * FROM teams ORDER BY updated_at DESC');
    const members = await db.select<MemberRow[]>('SELECT * FROM team_members ORDER BY team_id, slot');
    return teams.map((row) => toTeam(row, members.filter((m) => m.team_id === row.id)));
  }

  async getTeam(id: string): Promise<Team | null> {
    const db = await this.db;
    const [row] = await db.select<TeamRow[]>('SELECT * FROM teams WHERE id = $1', [id]);
    if (!row) return null;
    const members = await db.select<MemberRow[]>('SELECT * FROM team_members WHERE team_id = $1 ORDER BY slot', [id]);
    return toTeam(row, members);
  }

  async saveTeam(team: Team): Promise<void> {
    const db = await this.db;
    const params: unknown[] = [
      team.id, team.name, team.mode, team.format, team.game, team.folderId, team.createdAt, team.updatedAt, team.runId,
    ];

    // $1 is the team id, member values start at $10, MEMBER_COLUMNS - 1 per member (team_id is shared)
    const memberRows = team.members.map((m, i) => {
      const base = 10 + i * (MEMBER_COLUMNS - 1);
      params.push(
        m.slot, m.species, m.nickname, m.level, m.item, m.ability, m.nature, m.teraType,
        JSON.stringify(m.moves), JSON.stringify(m.evs), JSON.stringify(m.ivs), m.shiny ? 1 : 0,
      );
      const placeholders = Array.from({ length: MEMBER_COLUMNS - 1 }, (_, k) => `$${base + k}`);
      return `($1, ${placeholders.join(', ')})`;
    });
    const insertMembers = memberRows.length
      ? `INSERT OR ROLLBACK INTO team_members
           (team_id, slot, species, nickname, level, item, ability, nature, tera_type, moves, evs, ivs, shiny)
         VALUES ${memberRows.join(', ')};`
      : '';

    // one execute call runs on one connection, so this is a real transaction.
    // OR ROLLBACK and the folder subquery make sure a failure never leaves it open on the pooled connection
    await db.execute(
      `BEGIN IMMEDIATE;
       INSERT OR ROLLBACK INTO teams (id, name, mode, format, game, folder_id, created_at, updated_at, run_id)
       VALUES ($1, $2, $3, $4, $5, (SELECT id FROM folders WHERE id = $6), $7, $8, $9)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, mode = excluded.mode, format = excluded.format, game = excluded.game,
         folder_id = excluded.folder_id, updated_at = excluded.updated_at, run_id = excluded.run_id;
       DELETE FROM team_members WHERE team_id = $1;
       ${insertMembers}
       COMMIT;`,
      params,
    );
  }

  async deleteTeam(id: string): Promise<void> {
    const db = await this.db;
    await db.execute('DELETE FROM teams WHERE id = $1', [id]); // members go via ON DELETE CASCADE
  }

  async listFolders(): Promise<Folder[]> {
    const db = await this.db;
    return db.select<Folder[]>('SELECT id, name FROM folders ORDER BY name');
  }

  async saveFolder(folder: Folder): Promise<void> {
    const db = await this.db;
    await db.execute(
      'INSERT INTO folders (id, name) VALUES ($1, $2) ON CONFLICT(id) DO UPDATE SET name = excluded.name',
      [folder.id, folder.name],
    );
  }

  async deleteFolder(id: string): Promise<void> {
    const db = await this.db;
    await db.execute('DELETE FROM folders WHERE id = $1', [id]); // teams get folder_id = NULL via the foreign key
  }
}

function toTeam(row: TeamRow, members: MemberRow[]): Team {
  return {
    id: row.id,
    name: row.name,
    mode: row.mode,
    format: row.format,
    game: row.game,
    runId: row.run_id ?? null,
    folderId: row.folder_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    members: members.map(toMember),
  };
}

function toMember(row: MemberRow): TeamMember {
  return {
    slot: row.slot,
    species: row.species,
    nickname: row.nickname,
    level: row.level,
    item: row.item,
    ability: row.ability,
    nature: row.nature,
    teraType: row.tera_type,
    moves: JSON.parse(row.moves) as string[],
    evs: JSON.parse(row.evs) as StatTable,
    ivs: JSON.parse(row.ivs) as StatTable,
    shiny: row.shiny === 1,
  };
}
