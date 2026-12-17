import { Boss } from './bosses';
import { Run, RunEncounter, RunPokemon, RunRules, Team } from './models';
import { createTeam } from './team-list';

// nuzlocke rules as plain functions (plan 4.3, milestone 8)

export const DEFAULT_RULES: RunRules = { dupes: true, shiny: true, species: false, setMode: false };

// what each optional clause means, for the new run form
export const RULE_INFO: { key: keyof RunRules; label: string; note: string }[] = [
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

function nameOf(p: RunPokemon): string {
  return p.nickname ? `${p.nickname} (${p.species})` : p.species;
}
