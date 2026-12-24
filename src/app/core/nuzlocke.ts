import { Boss } from './bosses';
import { Encounter } from './encounters';
import { plainCatch } from './run-helper';
import { newMember, removeMember, setMember } from './members';
import { BooleanRule, Run, RunEncounter, RunPokemon, RunRules, Team, TeamMember } from './models';
import { createTeam } from './team-list';

// nuzlocke rules as plain functions (plan 4.3, milestone 8)

export const DEFAULT_RULES: RunRules = { dupes: true, shiny: true, species: false, setMode: false };

// what each optional clause means, for the new run form
export const RULE_INFO: { key: BooleanRule; label: string; note: string }[] = [
  { key: 'dupes', label: 'Dupes clause', note: "If the first Pokémon in an area is one you've already caught (or its evolution family), you can try again." },
  { key: 'shiny', label: 'Shiny clause', note: "A shiny can always be caught, and it doesn't use up the area's encounter." },
  { key: 'species', label: 'Species clause', note: 'Never more than one Pokémon from the same evolution family in the whole run.' },
  { key: 'setMode', label: 'Set mode', note: "No switching after you knock out the opponent's Pokémon." },
];

export interface NewRunOptions {
  id: string;
  teamId: string;
  name: string;
  game: string;
  rules: RunRules;
  now: number;
}

// a new run and its empty party team, linked by the team's run id
export function newRun(o: NewRunOptions): { run: Run; team: Team } {
  const name = o.name.trim() || 'Untitled run';
  const run: Run = { id: o.id, name, game: o.game, rules: { ...o.rules }, status: 'active', createdAt: o.now, updatedAt: o.now };
  const team = createTeam({ id: o.teamId, name, mode: 'nuzlocke', format: null, game: o.game, folderId: null, now: o.now });
  return { run, team: { ...team, runId: o.id } };
}

// the first boss in story order not beaten yet; null once they're all beaten
export function nextBoss(bosses: Boss[], beaten: ReadonlySet<string>): Boss | null {
  return bosses.find((b) => !beaten.has(b.id)) ?? null;
}

// the level cap is the next boss's highest level; none once every boss is beaten
export function levelCap(bosses: Boss[], beaten: ReadonlySet<string>): number | null {
  return nextBoss(bosses, beaten)?.aceLevel ?? null;
}

// what the rules say about a pokemon found in an area, before you try to catch it
// open: this is the area's encounter. shiny: catch it, the area stays open. dupe: try again, the area stays open
// used: the area's encounter is gone. blocked: the species clause forbids it and the area is used up
export type EncounterVerdict =
  | { kind: 'open' }
  | { kind: 'shiny' | 'dupe' | 'used' | 'blocked'; reason: string };

export interface EncounterCheck {
  rules: RunRules;
  area: string;
  species: string;
  shiny: boolean;
  encounters: RunEncounter[]; // this run's logged encounters
  caught: RunPokemon[]; // every catch in the run, dead and released too
  family: (species: string) => string; // showdown name -> evolution family id
}

export function checkEncounter(c: EncounterCheck): EncounterVerdict {
  if (c.rules.shiny && c.shiny) return { kind: 'shiny', reason: "Shiny clause: you can catch it, and it doesn't use up this area." };

  // a dupe retry leaves the area open, any other outcome is its one encounter
  const logged = c.encounters.find((e) => e.area === c.area && e.outcome !== 'dupe');
  if (logged) {
    const what = logged.species ? `${logged.species}, ${logged.outcome}` : logged.outcome;
    return { kind: 'used', reason: `You already had your encounter in ${c.area} (${what}).` };
  }

  const family = c.family(c.species);
  const same = c.caught.find((p) => c.family(p.species) === family);
  if (same && c.rules.dupes) return { kind: 'dupe', reason: `Dupes clause: you already caught ${nameOf(same)} from the same family. Try again.` };
  if (same && c.rules.species) return { kind: 'blocked', reason: `Species clause: you already caught ${nameOf(same)} from the same family, so this one can't be caught.` };
  return { kind: 'open' };
}

// why a catch can't join the party, or null when it can
export function partyBlock(pokemon: RunPokemon, all: RunPokemon[]): string | null {
  if (pokemon.status === 'party') return null;
  if (pokemon.status === 'dead') return `${nameOf(pokemon)} fainted and can't be used again.`;
  if (pokemon.status === 'released') return `${nameOf(pokemon)} was released.`;
  const party = all.filter((p) => p.runId === pokemon.runId && p.status === 'party').length;
  return party >= 6 ? 'Your party is full. Box someone first.' : null;
}

// moves a catch into the party, in `preferred` if that slot is free or else the first free one, with the set it
// had when it left (or a fresh one). returns why it can't join instead when the rules or a full party say no
export function joinParty(pokemon: RunPokemon, all: RunPokemon[], team: Team, preferred?: number): { pokemon: RunPokemon; team: Team } | string {
  const blocked = partyBlock(pokemon, all);
  if (blocked) return blocked;
  if (pokemon.status === 'party') return `${nameOf(pokemon)} is already in your party.`;
  // a catch keeps its party slot even if its member was removed on the team screen, and the database allows one per slot
  const used = new Set([...team.members.map((m) => m.slot), ...all.flatMap((p) => (p.status === 'party' ? [p.partySlot] : []))]);
  const slot = preferred !== undefined && !used.has(preferred) ? preferred : [0, 1, 2, 3, 4, 5].find((s) => !used.has(s));
  if (slot === undefined) return 'Your party is full. Box someone first.';
  const set = pokemon.set ?? newMember(slot, pokemon.species, null, 'nuzlocke');
  const member = { ...set, slot, species: pokemon.species, nickname: pokemon.nickname, level: pokemon.level ?? set.level, shiny: pokemon.shiny };
  return { pokemon: { ...pokemon, status: 'party', partySlot: slot, set: null }, team: setMember(team, member) };
}

export const ADDED_BY_HAND = 'Added by hand';

// a catch record for a party member added on the team screen, so it can be boxed or buried like any catch
// (games without encounter data have no other way in)
export function catchFromMember(member: TeamMember, runId: string, id: string, now: number): RunPokemon {
  return {
    id, runId, species: member.species, nickname: member.nickname, level: member.level, area: ADDED_BY_HAND,
    shiny: member.shiny, status: 'party', partySlot: member.slot, diedAt: null, diedTo: null, set: null, caughtAt: now,
  };
}

export interface LeaveParty {
  status: 'box' | 'dead' | 'released';
  diedAt?: string; // where it fainted
  diedTo?: string; // what knocked it out
}

// takes a catch out of the party (or the box) into the box, graveyard or released. its party set, with any
// level and moves changed on the team screen, is kept so it comes back the same
export function leaveParty(pokemon: RunPokemon, team: Team, to: LeaveParty): { pokemon: RunPokemon; team: Team } {
  const member = pokemon.status === 'party' ? team.members.find((m) => m.slot === pokemon.partySlot) : undefined;
  const dead = to.status === 'dead';
  return {
    pokemon: {
      ...pokemon,
      status: to.status,
      partySlot: null,
      set: member ?? pokemon.set,
      species: member?.species ?? pokemon.species, // evolved in the editor while in the party
      level: member?.level ?? pokemon.level,
      nickname: member ? member.nickname : pokemon.nickname,
      shiny: member ? member.shiny : pokemon.shiny, // the editor's shiny toggle carries over
      diedAt: dead ? to.diedAt?.trim() || null : null,
      diedTo: dead ? to.diedTo?.trim() || null : null,
    },
    team: member ? removeMember(team, member.slot) : team,
  };
}

// one fallen pokemon for the team sheet: "Rex (Poochyena), Lv 12, fell at Rustboro Gym to Nosepass"
export function fallenLine(p: RunPokemon): string {
  const level = p.level ? `, Lv ${p.level}` : '';
  const where = p.diedAt ? ` at ${p.diedAt}` : '';
  const to = p.diedTo ? ` to ${p.diedTo}` : '';
  return `${nameOf(p)}${level}${where || to ? `, fell${where}${to}` : ''}`;
}

// the fallen section of a copied team sheet, in the order they died (caught order stands in; no death time is kept)
export function fallenText(all: RunPokemon[]): string {
  const dead = all.filter((p) => p.status === 'dead');
  return dead.length ? `Fallen\n${dead.map((p) => `- ${fallenLine(p)}`).join('\n')}\n` : '';
}

// walking encounters only: fishing, surfing, rock smash and gifts need items, hms or story you may not have yet
const TIP_METHODS = new Set(['walk', 'dark-grass', 'grass-spots', 'cave-spots', 'bridge-spots', 'listed']);

// who you could find walking through the next `count` areas you haven't had an encounter in yet, one line per
// species (its first area wins), leaving out families you've already caught. feeds the encounter tips
export function upcomingFinds(
  areas: RunArea[], encounters: RunEncounter[], caughtFamilies: ReadonlySet<string>,
  speciesOf: (pokemonId: number) => string | null, family: (species: string) => string, count: number,
): { area: string; species: string }[] {
  const used = new Set(encounters.filter((e) => e.outcome !== 'dupe').map((e) => e.area));
  const seen = new Set<string>();
  const finds: { area: string; species: string }[] = [];
  for (const area of areas.filter((a) => !used.has(a.name)).slice(0, count)) {
    for (const row of area.rows.filter((r) => TIP_METHODS.has(r.method) && plainCatch(r))) {
      const species = speciesOf(row.pokemon);
      if (!species || seen.has(species) || caughtFamilies.has(family(species))) continue;
      seen.add(species);
      finds.push({ area: area.name, species });
    }
  }
  return finds;
}

// the gift rows that are the starter pick: all three starters given in one area. games that hand them out
// in different places (yellow gives bulbasaur in cerulean city) have no starter area
function starterRows(rows: Encounter[], starters: number[]): (row: Encounter) => boolean {
  const gifts = rows.filter((r) => r.method === 'gift' && starters.includes(r.pokemon));
  const area = [...new Set(gifts.map((r) => r.area))].find((a) => starters.every((id) => gifts.some((r) => r.area === a && r.pokemon === id)));
  return area && starters.length ? (row) => row.area === area && row.method === 'gift' && starters.includes(row.pokemon) : () => false;
}

// a game's starters: #1, #4 and #7 of its regional pokedex (species ids). black 2/white 2's dex opens with
// victini at #0, so a leading victini is skipped
export function starterSpecies(dexSpecies: number[]): number[] {
  const list = dexSpecies[0] === VICTINI ? dexSpecies.slice(1) : dexSpecies;
  return [list[0], list[3], list[6]].filter((id): id is number => id !== undefined);
}

const VICTINI = 494;

function nameOf(p: RunPokemon): string {
  return p.nickname ? `${p.nickname} (${p.species})` : p.species;
}

// one nuzlocke area: pokeapi's floors and parts of a place count as one ("Granite Cave (1F)", "Granite Cave (B1F)")
export interface RunArea {
  name: string;
  minLevel: number; // lowest level of anything found there
  order: number; // the level it's sorted by, see runAreas
  rows: Encounter[];
}

// encounter methods that show how far into the game an area is; gifts, trades, statics and roamers don't
const LAND = new Set(['walk', 'dark-grass', 'grass-spots', 'cave-spots', 'bridge-spots', 'rock-smash', 'seaweed', 'headbutt']);
const isWater = (method: string) => method.startsWith('surf') || method.includes('rod');
const middle = (r: Encounter) => (r.minLevel + r.maxLevel) / 2;

// areas in rough story order: by their land encounters' levels (middle of each range, so one odd 5-50 slot
// doesn't pull an area early); water-only areas by their highest level, since surf and rods come late but the
// old rod finds lv 5 everywhere; places with only gifts, trades, statics or roamers last
// shortcut: wild levels stand in for route order, switch to sourced data/games/<game>/areas.json once there is a source.
// rows that carry a story order (from the source) are sorted by it instead
export const STARTER_AREA = 'Starter';

// `starters` are the game's three starter pokemon ids (see starterIds). when one area gives all three as gifts,
// those gifts become their own "Starter" area at the top, and the place keeps its wild encounters
export function runAreas(rows: Encounter[], starters: number[] = []): RunArea[] {
  const byName = new Map<string, RunArea>();
  const isStarter = starterRows(rows, starters);
  for (const row of rows) {
    const name = isStarter(row) ? STARTER_AREA : row.area.replace(/\s*\(.*\)$/, '').trim();
    if (!name) continue;
    const area = byName.get(name) ?? { name, minLevel: row.minLevel, order: 0, rows: [] };
    area.minLevel = Math.min(area.minLevel, row.minLevel);
    area.rows.push(row);
    byName.set(name, area);
  }
  for (const area of byName.values()) {
    if (area.name === STARTER_AREA) {
      area.order = -Infinity;
      continue;
    }
    // a source in story order (the tracker data for games pokeapi has no encounters for) is used as is
    const story = area.rows.flatMap((r) => (r.order === undefined ? [] : [r.order]));
    if (story.length) {
      area.order = Math.min(...story);
      continue;
    }
    const land = area.rows.filter((r) => LAND.has(r.method));
    const water = area.rows.filter((r) => isWater(r.method));
    area.order = land.length ? Math.min(...land.map(middle))
      : water.length ? Math.max(...water.map((r) => r.maxLevel))
      : Infinity;
  }
  return [...byName.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

// a catch as it is now. while in the party its member on the team is the truth: evolved, levelled or renamed there
export function currentForm(pokemon: RunPokemon, team: Team | null): RunPokemon {
  const member = pokemon.status === 'party' ? team?.members.find((m) => m.slot === pokemon.partySlot) : undefined;
  return member ? { ...pokemon, species: member.species, level: member.level, nickname: member.nickname, shiny: member.shiny } : pokemon;
}

// what you first caught, when it has evolved or changed form since; null when it hasn't
export function caughtAs(pokemon: RunPokemon, encounters: RunEncounter[]): string | null {
  const first = encounters.find((e) => e.runPokemonId === pokemon.id)?.species;
  return first && first !== pokemon.species ? first : null;
}

// the ability after evolving: the same one if the new species has it, else the one in the same slot
// (evolution keeps the ability slot), else its first
export function evolvedAbility(ability: string | null, from: string[], into: string[]): string | null {
  if (ability && into.includes(ability)) return ability;
  const slot = ability ? from.indexOf(ability) : -1;
  return into[slot] ?? into[0] ?? ability;
}

// evolves a catch, keeping its moves, nickname, level and the rest of its set. a party member changes on the
// team; a boxed catch changes its record and the set it keeps for the party
export function evolveCatch(
  pokemon: RunPokemon, team: Team, into: string, ability: (current: string | null) => string | null,
): { pokemon: RunPokemon; team: Team } {
  const member = pokemon.status === 'party' ? team.members.find((m) => m.slot === pokemon.partySlot) : undefined;
  const evolve = (m: TeamMember): TeamMember => ({ ...m, species: into, ability: ability(m.ability) });
  return {
    pokemon: { ...pokemon, species: into, set: pokemon.set ? evolve(pokemon.set) : null },
    team: member ? setMember(team, evolve(member)) : team,
  };
}
