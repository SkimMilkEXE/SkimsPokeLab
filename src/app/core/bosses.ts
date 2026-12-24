import { TYPES } from './dex';

// curated gym leaders, elite four and champion per game (data/games/<version group>/bosses.json, plan 7.2)

export type BossKind = 'gym' | 'elite-four' | 'champion';

export interface Boss {
  id: string;
  name: string;
  kind: BossKind;
  types: string[]; // type specialty; empty for a mixed team
  aceLevel: number; // level of their highest-level pokemon (first battle)
  location?: string;
  badge?: string;
  team?: BossPokemon[]; // first battle, in the source's order
}

// moves, item and ability only when a source lists them; never filled in by guess
export interface BossPokemon {
  species: string; // showdown name
  level: number;
  moves?: string[];
  item?: string;
  ability?: string;
}

export interface BossFile {
  game: string; // version group key, same as its folder
  verified: boolean;
  sources: string[];
  notes?: string;
  bosses: Boss[]; // story order
}

const KIND_ORDER: BossKind[] = ['gym', 'elite-four', 'champion'];

// what's wrong with a bosses file, as readable lines; empty when it's fine. unverified files (imported rom hack
// data) keep their source's order, which can have gyms after the league (kanto in storm silver), and may lack badges
export function bossProblems(file: BossFile): string[] {
  const problems: string[] = [];
  if (!file.sources.length || file.sources.some((s) => !s.startsWith('https://'))) problems.push('every file needs https source urls');
  if (!file.bosses.length) problems.push('no bosses');
  const ids = new Set<string>();
  let lastKind = 0;
  for (const boss of file.bosses) {
    if (ids.has(boss.id)) problems.push(`${boss.id}: duplicate id`);
    ids.add(boss.id);
    const kind = KIND_ORDER.indexOf(boss.kind);
    if (kind < 0) problems.push(`${boss.id}: unknown kind ${boss.kind}`);
    else if (kind < lastKind && file.verified) problems.push(`${boss.id}: ${boss.kind} comes after a later stage`);
    lastKind = Math.max(lastKind, kind);
    for (const t of boss.types) if (!TYPES.includes(t)) problems.push(`${boss.id}: unknown type ${t}`);
    if (!Number.isInteger(boss.aceLevel) || boss.aceLevel < 1 || boss.aceLevel > 100) problems.push(`${boss.id}: level ${boss.aceLevel} isn't 1-100`);
    if (boss.kind === 'gym' && !boss.badge && file.verified) problems.push(`${boss.id}: gym without a badge`);
    if (boss.team) {
      if (!boss.team.length) problems.push(`${boss.id}: empty team`);
      for (const p of boss.team) {
        if (!Number.isInteger(p.level) || p.level < 1 || p.level > 100) problems.push(`${boss.id}: ${p.species} level ${p.level} isn't 1-100`);
      }
      const top = Math.max(...boss.team.map((p) => p.level));
      if (boss.team.length && top !== boss.aceLevel) problems.push(`${boss.id}: highest team level ${top} doesn't match aceLevel ${boss.aceLevel}`);
    }
  }
  return problems;
}
