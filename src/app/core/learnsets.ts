// showdown learnset codes: generation digit(s), a method letter, then extra data, e.g. "9L27", "8M", "7E", "4S1"

export type LearnMethod = 'level' | 'machine' | 'tutor' | 'egg' | 'event' | 'other';

export interface LearnSource {
  gen: number;
  method: LearnMethod;
  level: number | null; // only for level-up
}

const METHODS: Record<string, LearnMethod> = { L: 'level', M: 'machine', T: 'tutor', E: 'egg', S: 'event' };

export function parseSource(code: string): LearnSource | null {
  const match = /^(\d+)([A-Z])(.*)$/.exec(code);
  if (!match) return null;
  const method = METHODS[match[2]] ?? 'other';
  return { gen: Number(match[1]), method, level: method === 'level' ? Number(match[3]) || 1 : null };
}

const LABELS: Record<LearnMethod, string> = { level: 'Lv', machine: 'TM', tutor: 'Tutor', egg: 'Egg', event: 'Event', other: 'Other' };

// how a move is learned in one generation, as short labels in a stable order ("Lv 27", "TM", "Egg")
export function learnLabels(codes: string[], gen: number): { labels: string[]; level: number | null } {
  const sources = codes.map(parseSource).filter((s): s is LearnSource => s !== null && s.gen === gen);
  const levels = sources.filter((s) => s.method === 'level').map((s) => s.level ?? 1);
  const level = levels.length ? Math.min(...levels) : null;
  const order: LearnMethod[] = ['level', 'machine', 'tutor', 'egg', 'event', 'other'];
  const labels = order
    .filter((m) => sources.some((s) => s.method === m))
    .map((m) => (m === 'level' ? `${LABELS.level} ${level}` : LABELS[m]));
  return { labels, level };
}

// the newest generation with any learn data at or below `gen`, for pokemon missing from the newest games
export function newestGenWithData(codeLists: string[][], gen: number): number | null {
  const gens = codeLists.flat().map(parseSource).filter((s): s is LearnSource => s !== null && s.gen <= gen).map((s) => s.gen);
  return gens.length ? Math.max(...gens) : null;
}

// one game's learnsets as scripts/build-data.mjs writes them (assets/data/learnsets/<version-group>.json)
export interface GameLearnsetFile {
  moves: string[]; // move names, referred to by index below
  machines: Record<string, string>; // move index -> "TM26", "HM01", "TR12"
  pokemon: [number, { L?: [number, number][]; M?: number[]; T?: number[]; E?: number[]; O?: number[] }][]; // pokeapi id
}

export interface GameMove {
  name: string;
  labels: string[]; // "Lv 27", "TM26", "Tutor", "Egg", "Other"
  level: number | null;
}

// what one pokemon learns in that game; null when the game's data doesn't have it
export function gameMoves(file: GameLearnsetFile, pokemonId: number): GameMove[] | null {
  const entry = file.pokemon.find(([id]) => id === pokemonId)?.[1];
  if (!entry) return null;
  const moves = new Map<number, GameMove>();
  const add = (index: number, label: string, level: number | null = null) => {
    const move = moves.get(index) ?? { name: file.moves[index], labels: [], level: null };
    move.labels.push(label);
    if (level !== null) move.level = level;
    moves.set(index, move);
  };
  for (const [index, level] of entry.L ?? []) add(index, `${LABELS.level} ${level}`, level);
  for (const index of entry.M ?? []) add(index, file.machines[index] ?? LABELS.machine);
  for (const index of entry.T ?? []) add(index, LABELS.tutor);
  for (const index of entry.E ?? []) add(index, LABELS.egg);
  for (const index of entry.O ?? []) if (!moves.has(index)) add(index, LABELS.other); // e.g. move reminder, already listed
  return [...moves.values()];
}

// what a pokemon knows from levelling alone: the last `count` level-up moves learned at or below `level`, which is
// also how the games fill in a wild pokemon's moves. used when a catch has no moves set yet
export function levelUpMoves(file: GameLearnsetFile, pokemonId: number, level: number, count = 4): string[] {
  const entry = file.pokemon.find(([id]) => id === pokemonId)?.[1];
  const learned = (entry?.L ?? []).filter(([, at]) => at <= level).sort((a, b) => a[1] - b[1]).map(([index]) => file.moves[index]);
  const unique = learned.filter((move, i) => learned.lastIndexOf(move) === i); // a move learned twice counts at its last level
  return unique.slice(-count);
}
