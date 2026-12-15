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
