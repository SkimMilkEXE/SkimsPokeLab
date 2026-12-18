import { TYPES } from './dex';
import { formatEvs, STAT_LABELS } from './members';
import { StatTable, TeamMember } from './models';
import { toID } from './names';
import { clampLevel, evTotal, NATURES, setEv, setIv, STAT_KEYS, StatKey } from './stats';

// showdown's team text, both ways. the layout follows @pkmn/sets so pasting into showdown gives the same team

// one set as the text wrote it, before names are checked against the dex
export interface ShowdownSet {
  species: string;
  nickname: string | null;
  item: string | null;
  ability: string | null;
  level: number | null;
  teraType: string | null;
  nature: string | null;
  evs: Partial<StatTable>;
  ivs: Partial<StatTable>;
  moves: string[];
  shiny: boolean;
  unknown: string[]; // lines that matched nothing, like a move written without its "- "
  notKept: string[]; // lines pokelab has no field for yet, like "Gender"
}

// showdown accepts these spellings for stat names on EVs/IVs lines
const STAT_ALIASES: Record<string, StatKey> = {
  hp: 'hp', atk: 'atk', attack: 'atk', def: 'def', defense: 'def',
  spa: 'spa', satk: 'spa', spatk: 'spa', specialattack: 'spa', spc: 'spa', special: 'spa',
  spd: 'spd', sdef: 'spd', spdef: 'spd', specialdefense: 'spd',
  spe: 'spe', speed: 'spe',
};

// fields pokelab doesn't store; they're reported instead of silently dropped
const NOT_KEPT_PREFIXES: [string, string][] = [
  ['Happiness: ', 'Happiness'], ['Pokeball: ', 'Poké Ball'],
  ['Hidden Power: ', 'Hidden Power type'], ['Dynamax Level: ', 'Dynamax Level'], ['Gigantamax: ', 'Gigantamax'],
];

// "252 Atk / 4 SpD" -> { atk: 252, spd: 4 }. unknown stat names are skipped
function parseStats(text: string): Partial<StatTable> {
  const stats: Partial<StatTable> = {};
  for (const part of text.split('/')) {
    const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(part);
    const stat = match ? STAT_ALIASES[toID(match[2])] : undefined;
    if (match && stat) stats[stat] = Number(match[1]);
  }
  return stats;
}

// "Nick (Garchomp) (M) @ Choice Scarf" -> species, nickname and item
function parseNameLine(line: string, set: ShowdownSet): void {
  let rest = line;
  const at = rest.lastIndexOf(' @ ');
  if (at !== -1) {
    set.item = rest.slice(at + 3).trim() || null;
    rest = rest.slice(0, at);
  }
  rest = rest.trim();
  if (rest.endsWith(' (M)') || rest.endsWith(' (F)')) {
    set.notKept.push('Gender');
    rest = rest.slice(0, -4).trim();
  }
  const open = rest.lastIndexOf(' (');
  if (rest.endsWith(')') && open !== -1) {
    set.species = rest.slice(open + 2, -1).trim();
    set.nickname = rest.slice(0, open).trim() || null;
  } else {
    set.species = rest;
  }
}

export function parseShowdown(text: string): ShowdownSet[] {
  const sets: ShowdownSet[] = [];
  let set: ShowdownSet | null = null;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    // a blank line, a divider or a backup header ends the current set
    if (!line || line.startsWith('---') || line.startsWith('===')) {
      set = null;
      continue;
    }
    if (!set) {
      set = { species: '', nickname: null, item: null, ability: null, level: null, teraType: null, nature: null, evs: {}, ivs: {}, moves: [], shiny: false, unknown: [], notKept: [] };
      parseNameLine(line, set);
      sets.push(set);
      continue;
    }

    const notKept = NOT_KEPT_PREFIXES.find(([prefix]) => line.startsWith(prefix));
    if (line.startsWith('Ability: ') || line.startsWith('Trait: ')) set.ability = line.slice(line.indexOf(':') + 1).trim();
    else if (line.startsWith('Level: ')) set.level = Number(line.slice(7)) || null;
    else if (line.startsWith('Shiny: ')) set.shiny = toID(line.slice(7)) === 'yes';
    else if (line.startsWith('Tera Type: ')) set.teraType = line.slice(11).trim();
    else if (line.startsWith('EVs: ')) set.evs = parseStats(line.slice(5));
    else if (line.startsWith('IVs: ')) set.ivs = parseStats(line.slice(5));
    else if (/^[A-Za-z]+ [Nn]ature/.test(line)) set.nature = line.slice(0, line.indexOf(' '));
    else if (line.startsWith('-') || line.startsWith('~')) set.moves.push(line.slice(1).trim().replace(/^Hidden Power \[(\w+)\]$/, 'Hidden Power $1'));
    else if (notKept) set.notKept.push(notKept[1]);
    else set.unknown.push(line);
  }
  // drop the empty sets a stray header or blank species line would leave
  return sets.filter((s) => s.species);
}

// checks a name against the game data. returns the proper spelling, or null when it doesn't exist
export interface NameLookup {
  species(name: string): string | null;
  ability(name: string): string | null;
  item(name: string): string | null;
  move(name: string): string | null;
}

export interface ImportResult {
  members: TeamMember[];
  problems: string[]; // shown to the user: what was left out or changed, and why
}

const TERA_TYPES = [...TYPES, 'stellar'];
const MAX_MEMBERS = 6;

// turns parsed sets into team members. anything that isn't a real name is left out and listed in problems
export function toMembers(sets: ShowdownSet[], lookup: NameLookup): ImportResult {
  const members: TeamMember[] = [];
  const problems: string[] = [];
  if (sets.length > MAX_MEMBERS) problems.push(`The text has ${sets.length} Pokémon. Only the first ${MAX_MEMBERS} were imported.`);

  for (const set of sets.slice(0, MAX_MEMBERS)) {
    const species = lookup.species(set.species);
    if (!species) {
      problems.push(`"${set.species}" isn't a Pokémon PokeLab knows, so it was left out.`);
      continue;
    }
    const note = (text: string) => problems.push(`${species}: ${text}`);

    // checks one optional name; an unknown one becomes null and is reported
    const check = (value: string | null, find: (name: string) => string | null, what: string): string | null => {
      if (!value) return null;
      const found = find(value);
      if (!found) note(`no ${what} called "${value}", so it was left out.`);
      return found;
    };

    const moves: string[] = [];
    for (const name of set.moves) {
      const move = check(name, (n) => lookup.move(n), 'move');
      if (move && !moves.includes(move) && moves.length < 4) moves.push(move);
    }
    // a bare line that names a move is read as one, anything else is reported
    for (const line of set.unknown) {
      const move = lookup.move(line);
      if (move && !moves.includes(move) && moves.length < 4) moves.push(move);
      else if (!move) note(`"${line}" wasn't understood, so it was left out.`);
    }
    if (set.moves.length + set.unknown.filter((l) => lookup.move(l)).length > 4) note('only the first 4 moves were kept.');

    const nature = set.nature ? (NATURES.find((n) => toID(n.name) === toID(set.nature ?? ''))?.name ?? null) : null;
    if (set.nature && !nature) note(`"${set.nature}" isn't a nature, so it was left out.`);

    const tera = set.teraType ? TERA_TYPES.find((t) => t === toID(set.teraType ?? '')) : undefined;
    if (set.teraType && !tera) note(`"${set.teraType}" isn't a Tera type, so it was left out.`);

    // setEv keeps each stat within 252 and the total within 510
    let evs: StatTable = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    let ivs: StatTable = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    for (const stat of STAT_KEYS) {
      evs = setEv(evs, stat, set.evs[stat] ?? 0);
      ivs = setIv(ivs, stat, set.ivs[stat] ?? 31);
    }
    const askedEvs = STAT_KEYS.reduce((sum, s) => sum + (set.evs[s] ?? 0), 0);
    if (evTotal(evs) !== askedEvs) note('EVs went over 252 per stat or 510 in total, so they were lowered.');
    if (STAT_KEYS.some((s) => set.ivs[s] !== undefined && set.ivs[s] !== ivs[s])) note('IVs outside 0 to 31 were fixed.');

    const level = clampLevel(set.level ?? 100);
    if (set.level !== null && set.level !== level) note(`level ${set.level} isn't possible, so it was set to ${level}.`);

    if (set.notKept.length) note(`PokeLab doesn't store ${set.notKept.join(', ')} yet, so ${set.notKept.length > 1 ? 'they were' : 'it was'} left out.`);

    members.push({
      slot: members.length,
      species,
      nickname: set.nickname && toID(set.nickname) !== toID(species) ? set.nickname : null,
      level,
      item: check(set.item, (n) => lookup.item(n), 'item'),
      ability: check(set.ability, (n) => lookup.ability(n), 'ability'),
      nature,
      teraType: tera ? tera[0].toUpperCase() + tera.slice(1) : null,
      moves,
      evs,
      ivs,
      shiny: set.shiny,
    });
  }
  return { members, problems };
}

// "0 Atk / 30 Spe": only the ivs that aren't 31, like showdown
function formatIvs(ivs: StatTable): string {
  return STAT_KEYS.filter((s) => ivs[s] !== 31).map((s) => `${ivs[s]} ${STAT_LABELS[s]}`).join(' / ');
}

// showdown writes hidden power with its type in brackets
const moveText = (move: string) => /^Hidden Power [A-Z][a-z]+$/.test(move) ? `Hidden Power [${move.slice(13)}]` : move;

export function exportMember(m: TeamMember): string {
  const name = m.nickname && m.nickname !== m.species ? `${m.nickname} (${m.species})` : m.species;
  const lines = [m.item ? `${name} @ ${m.item}` : name];
  if (m.ability) lines.push(`Ability: ${m.ability}`);
  if (m.level !== 100) lines.push(`Level: ${m.level}`);
  if (m.shiny) lines.push('Shiny: Yes');
  if (m.teraType) lines.push(`Tera Type: ${m.teraType}`);
  const evs = formatEvs(m.evs);
  if (evs) lines.push(`EVs: ${evs}`);
  if (m.nature) lines.push(`${m.nature} Nature`);
  const ivs = formatIvs(m.ivs);
  if (ivs) lines.push(`IVs: ${ivs}`);
  for (const move of m.moves) lines.push(`- ${moveText(move)}`);
  return lines.join('\n');
}

// the whole team, one set per paragraph, in slot order
export function exportTeam(members: TeamMember[]): string {
  return [...members].sort((a, b) => a.slot - b.slot).map(exportMember).join('\n\n') + '\n';
}
