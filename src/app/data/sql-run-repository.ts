import {
  EncounterOutcome, Run, RunBoss, RunEncounter, RunPokemon, RunPokemonStatus, RunRules, RunStatus, TeamMember,
} from '../core/models';
import { AreaLink, RunPartner } from '../core/soul-link';
import { ShareSnapshot } from '../core/share-code';
import { SqlDb } from './migrations/migrations';
import { RunRepository } from './run-repository';

interface RunRow {
  id: string;
  name: string;
  game: string;
  rules: string;
  status: RunStatus;
  created_at: number;
  updated_at: number;
}

interface PokemonRow {
  id: string;
  run_id: string;
  species: string;
  nickname: string | null;
  level: number | null;
  area: string;
  shiny: number;
  status: RunPokemonStatus;
  party_slot: number | null;
  died_at: string | null;
  died_to: string | null;
  set_json: string | null;
  caught_at: number;
}

interface EncounterRow {
  run_id: string;
  area: string;
  species: string | null;
  outcome: EncounterOutcome;
  run_pokemon_id: string | null;
}

interface PartnerRow {
  run_id: string;
  partner_run_id: string;
  trainer: string;
  snapshot_json: string;
  changed_at: number;
  imported_at: number;
}

interface BossRow {
  run_id: string;
  boss_id: string;
  beaten_at: number;
}

// sqlite-backed runs. deleting a run removes its rows and party team through ON DELETE CASCADE
export class SqlRunRepository extends RunRepository {
  constructor(private readonly db: Promise<SqlDb>) {
    super();
  }

  async listRuns(): Promise<Run[]> {
    const db = await this.db;
    return (await db.select<RunRow[]>('SELECT * FROM runs ORDER BY updated_at DESC')).map(toRun);
  }

  async getRun(id: string): Promise<Run | null> {
    const db = await this.db;
    const [row] = await db.select<RunRow[]>('SELECT * FROM runs WHERE id = $1', [id]);
    return row ? toRun(row) : null;
  }

  async saveRun(run: Run): Promise<void> {
    const db = await this.db;
    await db.execute(
      `INSERT INTO runs (id, name, game, rules, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, game = excluded.game, rules = excluded.rules,
         status = excluded.status, updated_at = excluded.updated_at`,
      [run.id, run.name, run.game, JSON.stringify(run.rules), run.status, run.createdAt, run.updatedAt],
    );
  }

  async deleteRun(id: string): Promise<void> {
    const db = await this.db;
    await db.execute('DELETE FROM runs WHERE id = $1', [id]);
  }

  async listPokemon(runId: string): Promise<RunPokemon[]> {
    const db = await this.db;
    const rows = await db.select<PokemonRow[]>('SELECT * FROM run_pokemon WHERE run_id = $1 ORDER BY caught_at', [runId]);
    return rows.map(toPokemon);
  }

  async savePokemon(p: RunPokemon): Promise<void> {
    const db = await this.db;
    await db.execute(
      `INSERT INTO run_pokemon
         (id, run_id, species, nickname, level, area, shiny, status, party_slot, died_at, died_to, set_json, caught_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT(id) DO UPDATE SET
         species = excluded.species, nickname = excluded.nickname, level = excluded.level, area = excluded.area,
         shiny = excluded.shiny, status = excluded.status, party_slot = excluded.party_slot,
         died_at = excluded.died_at, died_to = excluded.died_to, set_json = excluded.set_json`,
      [
        p.id, p.runId, p.species, p.nickname, p.level, p.area, p.shiny ? 1 : 0, p.status, p.partySlot,
        p.diedAt, p.diedTo, p.set ? JSON.stringify(p.set) : null, p.caughtAt,
      ],
    );
  }

  async deletePokemon(id: string): Promise<void> {
    const db = await this.db;
    await db.execute('DELETE FROM run_pokemon WHERE id = $1', [id]); // encounters unlink via ON DELETE SET NULL
  }

  async listEncounters(runId: string): Promise<RunEncounter[]> {
    const db = await this.db;
    const rows = await db.select<EncounterRow[]>('SELECT * FROM run_encounters WHERE run_id = $1', [runId]);
    return rows.map((r) => ({
      runId: r.run_id, area: r.area, species: r.species, outcome: r.outcome, runPokemonId: r.run_pokemon_id,
    }));
  }

  async saveEncounter(e: RunEncounter): Promise<void> {
    const db = await this.db;
    await db.execute(
      `INSERT INTO run_encounters (run_id, area, species, outcome, run_pokemon_id) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT(run_id, area) DO UPDATE SET
         species = excluded.species, outcome = excluded.outcome, run_pokemon_id = excluded.run_pokemon_id`,
      [e.runId, e.area, e.species, e.outcome, e.runPokemonId],
    );
  }

  async deleteEncounter(runId: string, area: string): Promise<void> {
    const db = await this.db;
    await db.execute('DELETE FROM run_encounters WHERE run_id = $1 AND area = $2', [runId, area]);
  }

  async listBosses(runId: string): Promise<RunBoss[]> {
    const db = await this.db;
    const rows = await db.select<BossRow[]>('SELECT * FROM run_bosses WHERE run_id = $1', [runId]);
    return rows.map((r) => ({ runId: r.run_id, bossId: r.boss_id, beatenAt: r.beaten_at }));
  }

  async setBossBeaten(runId: string, bossId: string, beatenAt: number | null): Promise<void> {
    const db = await this.db;
    if (beatenAt === null) {
      await db.execute('DELETE FROM run_bosses WHERE run_id = $1 AND boss_id = $2', [runId, bossId]);
      return;
    }
    await db.execute(
      `INSERT INTO run_bosses (run_id, boss_id, beaten_at) VALUES ($1, $2, $3)
       ON CONFLICT(run_id, boss_id) DO UPDATE SET beaten_at = excluded.beaten_at`,
      [runId, bossId, beatenAt],
    );
  }

  async getPartner(runId: string): Promise<RunPartner | null> {
    const db = await this.db;
    const rows = await db.select<PartnerRow[]>('SELECT * FROM run_partners WHERE run_id = $1', [runId]);
    const r = rows[0];
    return r ? {
      runId: r.run_id, partnerRunId: r.partner_run_id, trainer: r.trainer,
      snapshot: JSON.parse(r.snapshot_json) as ShareSnapshot, // checked when the code was read, before it was saved
      changedAt: r.changed_at, importedAt: r.imported_at,
    } : null;
  }

  async savePartner(p: RunPartner): Promise<void> {
    const db = await this.db;
    await db.execute(
      `INSERT INTO run_partners (run_id, partner_run_id, trainer, snapshot_json, changed_at, imported_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT(run_id) DO UPDATE SET partner_run_id = excluded.partner_run_id, trainer = excluded.trainer,
         snapshot_json = excluded.snapshot_json, changed_at = excluded.changed_at, imported_at = excluded.imported_at`,
      [p.runId, p.partnerRunId, p.trainer, JSON.stringify(p.snapshot), p.changedAt, p.importedAt],
    );
  }

  async removePartner(runId: string): Promise<void> {
    const db = await this.db;
    await db.execute('DELETE FROM run_partners WHERE run_id = $1', [runId]);
    await db.execute('DELETE FROM run_links WHERE run_id = $1', [runId]);
  }

  async listLinks(runId: string): Promise<AreaLink[]> {
    const db = await this.db;
    const rows = await db.select<{ my_area: string; partner_area: string }[]>('SELECT my_area, partner_area FROM run_links WHERE run_id = $1', [runId]);
    return rows.map((r) => ({ myArea: r.my_area, partnerArea: r.partner_area }));
  }

  async saveLink(runId: string, link: AreaLink): Promise<void> {
    const db = await this.db;
    await db.execute(
      `INSERT INTO run_links (run_id, my_area, partner_area) VALUES ($1, $2, $3)
       ON CONFLICT(run_id, my_area) DO UPDATE SET partner_area = excluded.partner_area`,
      [runId, link.myArea, link.partnerArea],
    );
  }

  async deleteLink(runId: string, myArea: string): Promise<void> {
    const db = await this.db;
    await db.execute('DELETE FROM run_links WHERE run_id = $1 AND my_area = $2', [runId, myArea]);
  }
}

function toRun(row: RunRow): Run {
  return {
    id: row.id,
    name: row.name,
    game: row.game,
    rules: JSON.parse(row.rules) as RunRules,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPokemon(row: PokemonRow): RunPokemon {
  return {
    id: row.id,
    runId: row.run_id,
    species: row.species,
    nickname: row.nickname,
    level: row.level,
    area: row.area,
    shiny: row.shiny === 1,
    status: row.status,
    partySlot: row.party_slot,
    diedAt: row.died_at,
    diedTo: row.died_to,
    set: row.set_json ? (JSON.parse(row.set_json) as TeamMember) : null,
    caughtAt: row.caught_at,
  };
}
