import { Boss } from './bosses';
import { Run, RunRules, Team } from './models';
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
