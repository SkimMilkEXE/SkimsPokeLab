// smogon usage stats: reading the monthly "chaos" json, picking month and cutoff, and the sql that stores it

export interface UsageSource {
  format: string; // showdown format id, e.g. gen9ou
  month: string; // "2026-11"
  cutoff: number; // rating cutoff, e.g. 1695
  battles: number;
}

export interface UsageShare {
  value: string; // id as smogon writes it ("heavydutyboots"), a spread ("Jolly:0/252/0/0/4/252") or a tera type
  pct: number; // 0-100, share of this pokemon's teams
}

export interface UsageTeammate {
  species: string;
  pct: number; // share of this pokemon's teams that also have the teammate
  lift: number; // pct minus the teammate's own usage: how much more often than chance
}

export interface UsageCounter {
  species: string;
  score: number; // smogon's check score: (p - 4·d) as a percentage
  pct: number; // how often it ko'd or forced this pokemon out
  dev: number;
  matchups: number;
}

export interface PokemonUsage {
  species: string; // smogon's display name, compare with toID
  usagePct: number;
  rawCount: number; // teams it appeared on
  viability: number | null; // viability ceiling: best rating it reached
  moves: UsageShare[];
  items: UsageShare[];
  abilities: UsageShare[];
  spreads: UsageShare[];
  tera: UsageShare[];
  teammates: UsageTeammate[];
  counters: UsageCounter[];
}

export interface UsageImport {
  source: UsageSource;
  pokemon: PokemonUsage[];
}

// every limit in one place
export const USAGE_LIMITS = {
  moves: 20,
  items: 10,
  abilities: 5,
  spreads: 10,
  tera: 10,
  teammates: 20,
  counters: 20,
  minCounterMatchups: 20, // smogon's own floor for listing a check
  smallSample: 500, // fewer teams than this is flagged as a small sample
  keepMonths: 3,
};

export type ShareKind = 'move' | 'item' | 'ability' | 'spread' | 'tera';

type Weights = Record<string, number>;
interface ChaosPokemon {
  'Raw count'?: number;
  'Viability Ceiling'?: number[];
  usage?: number;
  Abilities?: Weights;
  Items?: Weights;
  Spreads?: Weights;
  Moves?: Weights;
  'Tera Types'?: Weights;
  Teammates?: Weights;
  'Checks and Counters'?: Record<string, { n: number; p: number; d: number }>;
}
interface Chaos {
  info?: { metagame?: string; cutoff?: number; 'number of battles'?: number };
  data?: Record<string, ChaosPokemon>;
}

const round = (n: number) => Math.round(n * 100) / 100;

// weights -> top shares as percentages of `total`. smogon writes "" and "nothing" for empty slots
function shares(weights: Weights | undefined, total: number, limit: number): UsageShare[] {
  return Object.entries(weights ?? {})
    .filter(([value]) => value && value !== 'nothing')
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, w]) => ({ value, pct: round((w / total) * 100) }));
}

// reads one chaos file. throws on anything that isn't one, so a bad download is never saved
export function parseChaos(json: unknown, month: string): UsageImport {
  const chaos = json as Chaos;
  const info = chaos?.info;
  if (!info?.metagame || typeof info.cutoff !== 'number' || !chaos.data || typeof chaos.data !== 'object') {
    throw new Error('not a smogon chaos stats file');
  }
  const data = chaos.data;
  const usageOf = (species: string) => (data[species]?.usage ?? 0) * 100;

  const pokemon = Object.entries(data).map(([species, p]): PokemonUsage => {
    // the abilities' weights add up to this pokemon's weighted team count
    const total = Object.values(p.Abilities ?? {}).reduce((sum, w) => sum + w, 0) || 1;
    // ranked by lift, not share: sharing a team with the most-used pokemon says little about synergy
    const teammates = Object.entries(p.Teammates ?? {})
      .map(([mate, w]) => ({ species: mate, pct: round((w / total) * 100), lift: round((w / total) * 100 - usageOf(mate)) }))
      .sort((a, b) => b.lift - a.lift)
      .slice(0, USAGE_LIMITS.teammates);
    const counters = Object.entries(p['Checks and Counters'] ?? {})
      .filter(([, c]) => c.n > USAGE_LIMITS.minCounterMatchups)
      .map(([foe, c]) => ({ species: foe, score: round((c.p - 4 * c.d) * 100), pct: round(c.p * 100), dev: round(c.d * 100), matchups: Math.round(c.n) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, USAGE_LIMITS.counters);
    return {
      species,
      usagePct: round((p.usage ?? 0) * 100),
      rawCount: p['Raw count'] ?? 0,
      viability: p['Viability Ceiling']?.[1] ?? null,
      moves: shares(p.Moves, total, USAGE_LIMITS.moves),
      items: shares(p.Items, total, USAGE_LIMITS.items),
      abilities: shares(p.Abilities, total, USAGE_LIMITS.abilities),
      spreads: shares(p.Spreads, total, USAGE_LIMITS.spreads),
      tera: shares(p['Tera Types'], total, USAGE_LIMITS.tera),
      teammates,
      counters,
    };
  });
  return {
    source: { format: info.metagame, month, cutoff: info.cutoff, battles: info['number of battles'] ?? 0 },
    pokemon: pokemon.sort((a, b) => b.usagePct - a.usagePct),
  };
}

// ---------- picking what to download ----------

// newest "YYYY-MM/" folder in smogon's /stats/ listing
export function latestMonth(listing: string): string | null {
  const months = [...listing.matchAll(/href="(\d{4}-\d{2})\/"/g)].map((m) => m[1]).sort();
  return months.at(-1) ?? null;
}

// cutoffs a /stats/<month>/chaos/ listing has for one format
export function formatCutoffs(listing: string, format: string): number[] {
  const escaped = format.replace(/[^a-z0-9]/g, '');
  return [...listing.matchAll(new RegExp(`href="${escaped}-(\\d+)\\.json"`, 'g'))].map((m) => Number(m[1])).sort((a, b) => a - b);
}

// which of smogon's rating cutoffs to download: the second-highest (1695 for ou, 1630 for most others) is good players
// with a decent sample; highest is top players only; all counts every battle (cutoff 0)
export type CutoffChoice = 'second' | 'highest' | 'all';

export function pickCutoff(cutoffs: number[], choice: CutoffChoice = 'second'): number | null {
  const sorted = [...new Set(cutoffs)].sort((a, b) => a - b);
  if (!sorted.length) return null;
  if (choice === 'highest') return sorted[sorted.length - 1];
  if (choice === 'all') return sorted[0];
  return sorted[Math.max(0, sorted.length - 2)];
}

// ---------- sql ----------

// literals instead of bound values: the whole import must be one execute call (one pooled connection) to be one
// transaction, and it holds far more values than sqlite allows binding. text from smogon is escaped here
export const sqlText = (s: string): string => `'${s.replace(/'/g, "''")}'`;
export const sqlNum = (n: number | null): string => (n === null || !Number.isFinite(n) ? 'NULL' : String(n));

// replaces this format's month (at any cutoff, so a changed cutoff setting doesn't leave the old one winning)
// and drops all but the newest months of the format
export function importSql(imp: UsageImport): string {
  const { format, month, cutoff, battles } = imp.source;
  const key = `${sqlText(format)}, ${sqlText(month)}, ${sqlNum(cutoff)}`;
  const where = `format = ${sqlText(format)} AND month = ${sqlText(month)}`;
  const tables = ['stats_meta', 'usage', 'usage_detail', 'usage_teammates', 'usage_counters'];

  const usage: string[] = [];
  const detail: string[] = [];
  const mates: string[] = [];
  const counters: string[] = [];
  const kinds: [ShareKind, keyof PokemonUsage][] = [['move', 'moves'], ['item', 'items'], ['ability', 'abilities'], ['spread', 'spreads'], ['tera', 'tera']];
  for (const p of imp.pokemon) {
    const s = sqlText(p.species);
    usage.push(`(${key}, ${s}, ${sqlNum(p.usagePct)}, ${sqlNum(p.rawCount)}, ${sqlNum(p.viability)})`);
    for (const [kind, field] of kinds) {
      for (const share of p[field] as UsageShare[]) detail.push(`(${key}, ${s}, '${kind}', ${sqlText(share.value)}, ${sqlNum(share.pct)})`);
    }
    for (const t of p.teammates) mates.push(`(${key}, ${s}, ${sqlText(t.species)}, ${sqlNum(t.pct)}, ${sqlNum(t.lift)})`);
    for (const c of p.counters) {
      counters.push(`(${key}, ${s}, ${sqlText(c.species)}, ${sqlNum(c.score)}, ${sqlNum(c.pct)}, ${sqlNum(c.dev)}, ${sqlNum(c.matchups)})`);
    }
  }
  const insert = (table: string, columns: string, rows: string[]) =>
    rows.length ? `INSERT INTO ${table} (${columns}) VALUES\n${rows.join(',\n')};` : '';
  const old = `format = ${sqlText(format)} AND month NOT IN (SELECT DISTINCT month FROM stats_meta WHERE format = ${sqlText(format)} ORDER BY month DESC LIMIT ${USAGE_LIMITS.keepMonths})`;

  return [
    'BEGIN IMMEDIATE;',
    ...tables.map((t) => `DELETE FROM ${t} WHERE ${where};`),
    `INSERT INTO stats_meta (format, month, cutoff, battles, imported_at) VALUES (${key}, ${sqlNum(battles)}, ${sqlNum(Date.now())});`,
    insert('usage', 'format, month, cutoff, species, usage_pct, raw_count, viability_ceiling', usage),
    insert('usage_detail', 'format, month, cutoff, species, kind, value, pct', detail),
    insert('usage_teammates', 'format, month, cutoff, species, teammate, pct, lift', mates),
    insert('usage_counters', 'format, month, cutoff, species, counter, score, pct, dev, matchups', counters),
    ...tables.map((t) => `DELETE FROM ${t} WHERE ${old};`),
    'COMMIT;',
  ].filter(Boolean).join('\n');
}
