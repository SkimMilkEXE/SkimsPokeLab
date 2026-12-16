import { effectiveness, TypeChart } from './analysis';
import { toID } from './names';
import { DOUBLES_ROLES, roleChecklist, SINGLES_ROLES } from './roles';
import { PokemonUsage, USAGE_LIMITS } from './usage';

// teammate suggestions (plan 6.2 A): score every pokemon in the format's usage stats against the current team.
// every part keeps its reasons, with the real numbers behind them

// every weight and scale in one place
export const SUGGEST_WEIGHTS = {
  synergy: 1,
  threats: 1,
  roles: 1,
  types: 1,
  usage: 1,
  liftPerPoint: 5, // 5 points of average teammate lift = 1 point of score
  perThreat: 0.5, // each unanswered top threat it checks
  perRole: 1, // each missing role it fills
  perType: 0.5, // each shared weakness it resists (or adds to)
  usagePerPoint: 20, // 20% usage = 1 point of score
  topThreats: 30, // how many of the most used pokemon count as threats
  roleMoveShare: 30, // a move counts towards a role when at least this % of sets run it
  sharedWeakness: 2, // members weak to a type before it counts as a shared weakness
  minUsagePct: 1, // rarer pokemon are skipped: their teammate lift comes from a handful of players
  minSwapGain: 0.5, // a swap must beat the member's own score on the team by this much to be suggested
  swaps: 3, // swap suggestions shown
};

export type SuggestWeights = typeof SUGGEST_WEIGHTS;

export interface SuggestMember {
  name: string;
  species: string;
  types: string[];
  ability: string | null;
  item: string | null;
  moves: string[];
}

export interface SuggestInput {
  team: SuggestMember[];
  pokemon: PokemonUsage[]; // the format's whole month
  typesOf: (species: string) => string[] | null; // null for pokemon missing from the bundled dex
  chart: TypeChart;
  gen: number;
  doubles: boolean;
  moveName?: (id: string) => string; // smogon id -> name, for the reasons
  minBattles?: number; // settings: pokemon on fewer teams are skipped (default USAGE_LIMITS.smallSample)
  weights?: Partial<SuggestWeights>; // settings: the user's part weights
}

export interface Suggestion {
  species: string;
  usagePct: number;
  score: number;
  parts: { synergy: number; threats: number; roles: number; types: number; usage: number };
  why: string[];
}

const round = (n: number) => Math.round(n * 100) / 100;

// long lists name the first few and count the rest
const SHOWN_NAMES = 4;
const listNames = (names: string[]) =>
  names.length > SHOWN_NAMES + 1 ? `${names.slice(0, SHOWN_NAMES).join(', ')} and ${names.length - SHOWN_NAMES} more` : names.join(', ');

// types at least `sharedWeakness` members take super-effective damage from
export function sharedWeaknesses(team: SuggestMember[], chart: TypeChart, gen: number): string[] {
  return Object.keys(chart).filter((attack) =>
    team.filter((m) => effectiveness(chart, attack, m.types, m.ability, gen) > 1).length >= SUGGEST_WEIGHTS.sharedWeakness);
}

export function suggestTeammates(input: SuggestInput): Suggestion[] {
  const w = { ...SUGGEST_WEIGHTS, ...input.weights };
  const moveName = input.moveName ?? ((id: string) => id);
  const onTeam = new Set(input.team.map((m) => toID(m.species)));
  const byId = new Map(input.pokemon.map((p) => [toID(p.species), p]));

  // top threats nobody on the team appears as a check or counter for
  const unanswered = input.pokemon
    .filter((p) => !onTeam.has(toID(p.species)))
    .slice(0, w.topThreats)
    .filter((t) => !t.counters.some((c) => onTeam.has(toID(c.species))));

  const rules = input.doubles ? DOUBLES_ROLES : SINGLES_ROLES;
  const covered = roleChecklist(input.team, rules);
  const missingRoles = rules.filter((r) => !covered.find((c) => c.role === r.role)?.by.length);
  const shared = sharedWeaknesses(input.team, input.chart, input.gen);

  return input.pokemon
    .filter((p) => !onTeam.has(toID(p.species)) && p.rawCount >= (input.minBattles ?? USAGE_LIMITS.smallSample) && p.usagePct >= w.minUsagePct
      && input.typesOf(p.species))
    .map((p): Suggestion => {
      const why: string[] = [];
      const id = toID(p.species);

      // synergy: lift either way round, averaged over the whole team (unknown pairs count as 0)
      const lifts = input.team.map((m) => ({
        name: m.name,
        lift: p.teammates.find((t) => toID(t.species) === toID(m.species))?.lift
          ?? byId.get(toID(m.species))?.teammates.find((t) => toID(t.species) === id)?.lift ?? 0,
      }));
      const avgLift = input.team.length ? lifts.reduce((sum, l) => sum + l.lift, 0) / input.team.length : 0;
      const good = lifts.filter((l) => l.lift >= 1).sort((a, b) => b.lift - a.lift);
      if (good.length) why.push(`Often paired with ${good.map((l) => `${l.name} (+${l.lift})`).join(', ')}`);

      // a pokemon can be listed as a check for its own mirror match; that doesn't answer anything
      const checks = unanswered.filter((t) => toID(t.species) !== id && t.counters.some((c) => toID(c.species) === id));
      if (checks.length) why.push(`Checks ${listNames(checks.map((t) => t.species))}, which nobody on your team does`);

      // roles from moves most sets run, plus its most common ability and item
      const ability = p.abilities[0]?.value ?? null;
      const item = p.items[0]?.value ?? null;
      const roleMoves = p.moves.filter((m) => m.pct >= w.roleMoveShare);
      const fills = missingRoles.flatMap((rule) => {
        const move = roleMoves.find((m) => rule.moves?.includes(m.value));
        if (move) return [`${rule.role} (${moveName(move.value)} on ${Math.round(move.pct)}% of sets)`];
        if (ability && rule.abilities?.includes(ability)) return [`${rule.role} (its ability)`];
        if (item && rule.items?.includes(item)) return [`${rule.role} (its item)`];
        return [];
      });
      if (fills.length) why.push(`Fills ${fills.join(', ')}`);

      const types = input.typesOf(p.species) ?? [];
      const resists = shared.filter((t) => effectiveness(input.chart, t, types, ability, input.gen) < 1);
      const adds = shared.filter((t) => effectiveness(input.chart, t, types, ability, input.gen) > 1);
      const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
      const typeList = (types: string[]) => types.length > 1
        ? `${types.slice(0, -1).map(cap).join(', ')} and ${cap(types[types.length - 1])}, shared weaknesses` : `${cap(types[0])}, a shared weakness`;
      if (resists.length) why.push(`Resists ${typeList(resists)}`);
      if (adds.length) why.push(`Also weak to ${typeList(adds)} already`);
      why.push(`On ${p.usagePct}% of teams`);

      const parts = {
        synergy: round((avgLift / w.liftPerPoint) * w.synergy),
        threats: round(checks.length * w.perThreat * w.threats),
        roles: round(fills.length * w.perRole * w.roles),
        types: round((resists.length - adds.length) * w.perType * w.types),
        usage: round((p.usagePct / w.usagePerPoint) * w.usage),
      };
      const score = round(parts.synergy + parts.threats + parts.roles + parts.types + parts.usage);
      return { species: p.species, usagePct: p.usagePct, score, parts, why };
    })
    .sort((a, b) => b.score - a.score || b.usagePct - a.usagePct);
}

// patch the gaps (analysis screen): for each type, the most used pokemon that resist it or are immune to it
export function patchGaps(
  gaps: string[], pokemon: PokemonUsage[], typesOf: (species: string) => string[] | null, chart: TypeChart, gen: number,
  onTeam: string[], perType = 3, minBattles: number = USAGE_LIMITS.smallSample,
): Map<string, { species: string; usagePct: number; multiplier: number }[]> {
  const team = new Set(onTeam.map(toID));
  const pool = pokemon.filter((p) => !team.has(toID(p.species)) && p.rawCount >= minBattles && typesOf(p.species));
  return new Map(gaps.map((attack) => [attack, pool
    .map((p) => ({ species: p.species, usagePct: p.usagePct, multiplier: effectiveness(chart, attack, typesOf(p.species) ?? [], p.abilities[0]?.value ?? null, gen) }))
    .filter((p) => p.multiplier < 1)
    .slice(0, perType)]));
}

// a usage entry as a team member: its most common moves, ability and item
function memberFromUsage(species: string, usage: PokemonUsage | undefined, typesOf: (species: string) => string[] | null): SuggestMember {
  return {
    name: species,
    species,
    types: typesOf(species) ?? [],
    ability: usage?.abilities[0]?.value ?? null,
    item: usage?.items[0]?.value ?? null,
    moves: (usage?.moves ?? []).filter((m) => m.value && m.value !== 'nothing').slice(0, 4).map((m) => m.value),
  };
}

export interface Swap {
  index: number; // the member's place in input.team
  out: SuggestMember;
  keepScore: number; // the member's own score as a teammate for the rest of the team
  replacement: Suggestion; // the best pick for the rest of the team, with its reasons
  gain: number;
  weaknessesFixed: string[]; // shared weaknesses gone after the swap
  weaknessesAdded: string[]; // new shared weaknesses after the swap
  quadWeak: string[]; // types that hit the replacement for 4×
  rolesGained: string[];
  rolesLost: string[];
}

// swap suggestions: for each member, the best pick for the team without it, when that pick clearly beats the member's
// own score for the same team. members missing from the stats (or below the minimum) can't be compared, so are skipped
export function suggestSwaps(input: SuggestInput): Swap[] {
  const w = { ...SUGGEST_WEIGHTS, ...input.weights };
  const byId = new Map(input.pokemon.map((p) => [toID(p.species), p]));
  const rules = input.doubles ? DOUBLES_ROLES : SINGLES_ROLES;
  const covered = (team: SuggestMember[]) => new Set(roleChecklist(team, rules).filter((r) => r.by.length).map((r) => r.role));
  const shared = new Set(sharedWeaknesses(input.team, input.chart, input.gen));
  const roles = covered(input.team);

  return input.team
    .flatMap((out, index): Swap[] => {
      const rest = input.team.filter((_, i) => i !== index);
      const scored = suggestTeammates({ ...input, team: rest });
      const keep = scored.find((s) => toID(s.species) === toID(out.species));
      const replacement = scored.find((s) => toID(s.species) !== toID(out.species));
      if (!keep || !replacement) return [];
      const gain = round(replacement.score - keep.score);
      if (gain < w.minSwapGain) return [];

      const incoming = memberFromUsage(replacement.species, byId.get(toID(replacement.species)), input.typesOf);
      const after = [...rest, incoming];
      const sharedAfter = new Set(sharedWeaknesses(after, input.chart, input.gen));
      const rolesAfter = covered(after);
      return [{
        index, out, keepScore: keep.score, replacement, gain,
        weaknessesFixed: [...shared].filter((t) => !sharedAfter.has(t)),
        weaknessesAdded: [...sharedAfter].filter((t) => !shared.has(t)),
        quadWeak: Object.keys(input.chart).filter((t) => effectiveness(input.chart, t, incoming.types, incoming.ability, input.gen) >= 4),
        rolesGained: [...rolesAfter].filter((r) => !roles.has(r)),
        rolesLost: [...roles].filter((r) => !rolesAfter.has(r)),
      }];
    })
    .sort((a, b) => b.gain - a.gain)
    // one card per incoming pokemon, keeping its biggest gain
    .filter((swap, i, all) => all.findIndex((s) => s.replacement.species === swap.replacement.species) === i)
    .slice(0, w.swaps);
}

// complete my team: fill `open` slots one at a time with the top suggestion, scoring again after each pick
// so the next one fits the team as it now stands. a pick joins with its most common moves, ability and item
export function completeTeam(input: SuggestInput, open: number): Suggestion[] {
  const picks: Suggestion[] = [];
  const team = [...input.team];
  const byId = new Map(input.pokemon.map((p) => [toID(p.species), p]));
  for (let i = 0; i < open; i++) {
    const best = suggestTeammates({ ...input, team })[0];
    if (!best) break;
    picks.push(best);
    team.push(memberFromUsage(best.species, byId.get(toID(best.species)), input.typesOf));
  }
  return picks;
}
