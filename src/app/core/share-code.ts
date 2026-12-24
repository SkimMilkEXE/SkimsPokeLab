import { EncounterOutcome, Run, RunBoss, RunEncounter, RunPokemon, RunPokemonStatus, RunRules, TypeClause } from './models';

// soul link share codes (plan 16.3.1): a run's catches, encounters and beaten bosses as text two players swap.
// nothing goes online. reading a code is a trust boundary, so every field is checked and a bad code is refused whole

export const CODE_PREFIX = 'PKL1-';
const CODE_VERSION = 1;
const MAX_CODE_LENGTH = 64 * 1024; // pasted text
const MAX_JSON_LENGTH = 1024 * 1024; // after inflating, so a tiny code can't expand into gigabytes
const MAX_ITEMS = 2000;
const MAX_TEXT = 120;

const STATUSES: RunPokemonStatus[] = ['party', 'box', 'dead', 'released'];
const OUTCOMES: EncounterOutcome[] = ['caught', 'failed', 'fled', 'skipped', 'dupe'];
const TYPE_CLAUSES: TypeClause[] = ['off', 'party', 'both'];

export interface SharedCatch {
  id: string;
  species: string; // showdown name
  nickname: string | null;
  level: number | null;
  area: string;
  status: RunPokemonStatus;
  partySlot: number | null;
  diedAt: string | null;
  diedTo: string | null;
  shiny: boolean;
}

export interface SharedEncounter {
  area: string;
  outcome: EncounterOutcome;
  pokemonId: string | null;
}

// what one code holds. no moves or evs, which keeps codes short
export interface ShareSnapshot {
  runId: string;
  trainer: string;
  game: string;
  rules: RunRules;
  sentAt: number; // when the code was made, so an older code than the stored one is ignored
  pokemon: SharedCatch[];
  encounters: SharedEncounter[];
  bosses: string[]; // beaten boss ids
}

// free text is cut to what a reader accepts, so your own long note never makes your code unreadable
const cap = (v: string | null, max = MAX_TEXT) => (v ? v.slice(0, max) : null);

export function buildSnapshot(
  run: Run, pokemon: RunPokemon[], encounters: RunEncounter[], bosses: RunBoss[], trainer: string, now: number,
): ShareSnapshot {
  return {
    runId: run.id, trainer: cap(trainer.trim(), 40) ?? 'Trainer', game: run.game, rules: { ...run.rules, liveRoom: undefined }, sentAt: now,
    pokemon: pokemon.map((p) => ({
      id: p.id, species: p.species, nickname: cap(p.nickname), level: p.level, area: cap(p.area) ?? '?', status: p.status,
      partySlot: p.partySlot, diedAt: cap(p.diedAt), diedTo: cap(p.diedTo), shiny: p.shiny,
    })),
    encounters: encounters.map((e) => ({ area: cap(e.area) ?? '?', outcome: e.outcome, pokemonId: e.runPokemonId })),
    bosses: bosses.map((b) => b.bossId),
  };
}

// ---------- text encoding: json, deflated with the browser's own CompressionStream, as base64url ----------

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const input = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  const reader = input.pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader(); // lib types disagree on the chunk type
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('too big');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b); // a loop, since spreading a big array overflows the stack
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export async function encodeShareCode(snapshot: ShareSnapshot): Promise<string> {
  const json = JSON.stringify({ app: 'skims-pokelab', v: CODE_VERSION, ...snapshot });
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return CODE_PREFIX + toBase64Url(packed);
}

export type DecodeResult = { snapshot: ShareSnapshot; error?: never } | { snapshot?: never; error: string };

// a pasted code back into a snapshot. `knownSpecies` checks names against the dex. any problem refuses the whole code
export async function decodeShareCode(text: string, knownSpecies: (name: string) => boolean): Promise<DecodeResult> {
  const code = text.replace(/\s+/g, ''); // chat apps wrap long lines
  if (!code.startsWith('PKL')) return { error: "This isn't a Skim's PokeLab share code." };
  if (!code.startsWith(CODE_PREFIX)) return { error: 'This code is from a newer version of the app. Update the app to read it.' };
  if (code.length > MAX_CODE_LENGTH) return { error: 'This code is too long to be a share code.' };
  let raw: unknown;
  try {
    const json = await pipe(fromBase64Url(code.slice(CODE_PREFIX.length)), new DecompressionStream('deflate-raw'), MAX_JSON_LENGTH);
    raw = JSON.parse(new TextDecoder().decode(json));
  } catch {
    return { error: "This code is damaged or incomplete. Ask your partner to copy it again." };
  }
  const problem = snapshotProblem(raw, knownSpecies);
  return problem ? { error: `This code can't be used: ${problem}.` } : { snapshot: cleanSnapshot(raw as Record<string, unknown>) };
}

// ---------- validation ----------

const isText = (v: unknown, max = MAX_TEXT): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const isOptionalText = (v: unknown) => v === null || isText(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isList = (v: unknown): v is unknown[] => Array.isArray(v) && v.length <= MAX_ITEMS;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// the first thing wrong with a decoded code, in plain words; null when it's fine
function snapshotProblem(raw: unknown, knownSpecies: (name: string) => boolean): string | null {
  if (!isObject(raw) || raw['app'] !== 'skims-pokelab') return "it isn't a share code";
  if (raw['v'] !== CODE_VERSION) return 'it is from a different version of the app';
  if (!isText(raw['runId']) || !isText(raw['game']) || !isText(raw['trainer'], 40)) return 'the run details are missing';
  if (!isInt(raw['sentAt'], 0, Number.MAX_SAFE_INTEGER)) return 'its date is missing';
  const rules = raw['rules'];
  if (!isObject(rules) || !['dupes', 'shiny', 'species', 'setMode'].every((k) => typeof rules[k] === 'boolean')) return 'its rules are missing';
  if (rules['typeClause'] !== undefined && !TYPE_CLAUSES.includes(rules['typeClause'] as TypeClause)) return 'its type clause is unknown';
  if (!isList(raw['pokemon']) || !isList(raw['encounters']) || !isList(raw['bosses'])) return 'its lists are missing';
  for (const p of raw['pokemon']) {
    if (!isObject(p) || !isText(p['id']) || !isText(p['species']) || !isText(p['area'])) return 'a Pokémon is missing its details';
    if (!knownSpecies(p['species'])) return `"${p['species']}" isn't a known Pokémon`;
    if (!STATUSES.includes(p['status'] as RunPokemonStatus) || typeof p['shiny'] !== 'boolean') return `${p['species']} has an unknown status`;
    if (!(p['level'] === null || isInt(p['level'], 1, 100)) || !(p['partySlot'] === null || isInt(p['partySlot'], 0, 5))) return `${p['species']} has a bad level or party slot`;
    if (![p['nickname'], p['diedAt'], p['diedTo']].every(isOptionalText)) return `${p['species']} has bad text`;
  }
  for (const e of raw['encounters']) {
    if (!isObject(e) || !isText(e['area']) || !OUTCOMES.includes(e['outcome'] as EncounterOutcome) || !isOptionalText(e['pokemonId'])) return 'an encounter is missing its details';
  }
  if (!raw['bosses'].every((b) => isText(b))) return 'a boss is missing';
  return null;
}

// only the known fields, so nothing extra from a code is ever stored
function cleanSnapshot(raw: Record<string, unknown>): ShareSnapshot {
  const r = raw['rules'] as Record<string, unknown>;
  const rules: RunRules = { dupes: r['dupes'] as boolean, shiny: r['shiny'] as boolean, species: r['species'] as boolean, setMode: r['setMode'] as boolean };
  if (typeof r['soulLink'] === 'boolean') rules.soulLink = r['soulLink'];
  if (typeof r['linkStarters'] === 'boolean') rules.linkStarters = r['linkStarters'];
  if (r['typeClause'] !== undefined) rules.typeClause = r['typeClause'] as TypeClause;
  return {
    runId: raw['runId'] as string, trainer: raw['trainer'] as string, game: raw['game'] as string, rules, sentAt: raw['sentAt'] as number,
    pokemon: (raw['pokemon'] as Record<string, unknown>[]).map((p) => ({
      id: p['id'] as string, species: p['species'] as string, nickname: p['nickname'] as string | null, level: p['level'] as number | null,
      area: p['area'] as string, status: p['status'] as RunPokemonStatus, partySlot: p['partySlot'] as number | null,
      diedAt: p['diedAt'] as string | null, diedTo: p['diedTo'] as string | null, shiny: p['shiny'] as boolean,
    })),
    encounters: (raw['encounters'] as Record<string, unknown>[]).map((e) => ({
      area: e['area'] as string, outcome: e['outcome'] as EncounterOutcome, pokemonId: e['pokemonId'] as string | null,
    })),
    bosses: [...(raw['bosses'] as string[])],
  };
}
