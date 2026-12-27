import { BOSS_PREP_RULES, BossPrepResult, PrepPick } from './boss-prep';
import { RunEncounter, RunPokemon, RunRules } from './models';
import { toID } from './names';
import { STARTER_AREA } from './nuzlocke';
import { SharedCatch, ShareSnapshot } from './share-code';

// soul link rules (plan 16.3.1) as plain functions. both players' first encounters in the same area form a pair;
// if one of a pair faints the other is dead too, a failed encounter breaks the pair, and a pair is boxed together

// what the soul link options mean, for the new run form and the run's rule list
export const SOUL_LINK_INFO = {
  soulLink: "Play alongside a partner. Your first catches in the same area are a pair: if one faints, both are dead; if either of you fails an area, that pair can't be used; and a pair is in the party or the box together. You swap share codes to stay in sync, by hand or live through a room code.",
  linkStarters: 'Your two starters are a pair too.',
  typeClause: {
    off: 'No type clause.',
    party: 'Type clause: no two Pokémon in your party share a primary type.',
    both: "Type clause: no primary type repeats across both players' parties.",
  },
} as const;

export type PairState = 'alive' | 'dead' | 'broken' | 'waiting' | 'unpaired';

export interface SoulPair {
  area: string; // your area name
  partnerArea: string | null;
  mine: RunPokemon | null;
  theirs: SharedCatch | null;
  state: PairState;
  reason: string;
}

// a soul link partner: their last share code, decoded and checked, for one of your runs
export interface RunPartner {
  runId: string; // your run
  partnerRunId: string; // the run their codes come from, so codes from another run are refused
  trainer: string;
  snapshot: ShareSnapshot;
  changedAt: number; // their code's time, to ignore older codes
  importedAt: number;
}

// a manual pair of areas, for the few spelled differently between the two games
export interface AreaLink {
  myArea: string;
  partnerArea: string;
}

export interface MyRun {
  pokemon: RunPokemon[];
  encounters: RunEncounter[];
}

const FAILED = new Set(['failed', 'fled', 'skipped']);
const gone = (status: string) => status === 'dead' || status === 'released';
const nameOf = (p: { nickname: string | null; species: string }) => p.nickname || p.species;
const lost = (p: { status: string; diedAt: string | null }) => (p.status === 'released' ? 'was released' : `fainted${p.diedAt ? ` at ${p.diedAt}` : ''}`);

// one row per area either player has an encounter in, in your encounter order, then the partner's extra areas.
// the counted encounter's catch is the pair; shinies and other extra catches are unpaired
export function pairRuns(mine: MyRun, partner: ShareSnapshot, links: AreaLink[], rules: RunRules): SoulPair[] {
  const myById = new Map(mine.pokemon.map((p) => [p.id, p]));
  const theirById = new Map(partner.pokemon.map((p) => [p.id, p]));
  const theirByArea = new Map(partner.encounters.filter((e) => e.outcome !== 'dupe').map((e) => [toID(e.area), e]));
  const linkOf = new Map(links.map((l) => [toID(l.myArea), l.partnerArea]));
  const pairs: SoulPair[] = [];
  const usedTheirs = new Set<string>();
  const pairedMine = new Set<string>();

  for (const enc of mine.encounters.filter((e) => e.outcome !== 'dupe')) {
    const myCatch = enc.runPokemonId ? myById.get(enc.runPokemonId) ?? null : null;
    const theirEnc = theirByArea.get(toID(linkOf.get(toID(enc.area)) ?? enc.area)) ?? null;
    const theirCatch = theirEnc?.pokemonId ? theirById.get(theirEnc.pokemonId) ?? null : null;
    if (theirEnc) usedTheirs.add(toID(theirEnc.area));
    if (myCatch) pairedMine.add(myCatch.id);
    const pair = { area: enc.area, partnerArea: theirEnc?.area ?? null, mine: myCatch, theirs: theirCatch };

    if (toID(enc.area) === toID(STARTER_AREA) && !rules.linkStarters) {
      pairs.push({ ...pair, state: 'unpaired', reason: "Starters aren't linked in this run." });
    } else if (FAILED.has(enc.outcome)) {
      pairs.push({ ...pair, state: 'broken', reason: `You didn't catch anything in ${enc.area}, so this pair can't be used.` });
    } else if (theirEnc && FAILED.has(theirEnc.outcome)) {
      pairs.push({ ...pair, state: 'broken', reason: `${partner.trainer} didn't catch anything in ${theirEnc.area}, so this pair can't be used.` });
    } else if (!theirEnc || !theirCatch) {
      pairs.push({ ...pair, state: 'waiting', reason: `${partner.trainer} hasn't caught anything in ${enc.area} yet.` });
    } else if (myCatch && gone(myCatch.status)) {
      pairs.push({ ...pair, state: 'dead', reason: `${nameOf(myCatch)} ${lost(myCatch)}, so ${nameOf(theirCatch)} is dead too.` });
    } else if (gone(theirCatch.status)) {
      pairs.push({ ...pair, state: 'dead', reason: `${nameOf(theirCatch)} ${lost(theirCatch)}, so ${myCatch ? nameOf(myCatch) : 'your catch'} is dead too.` });
    } else {
      pairs.push({ ...pair, state: 'alive', reason: 'Both are alive.' });
    }
  }

  // areas only the partner has done so far
  for (const enc of partner.encounters.filter((e) => e.outcome !== 'dupe' && !usedTheirs.has(toID(e.area)))) {
    const theirCatch = enc.pokemonId ? theirById.get(enc.pokemonId) ?? null : null;
    pairs.push({ area: enc.area, partnerArea: enc.area, mine: null, theirs: theirCatch, state: 'waiting', reason: `You haven't caught anything in ${enc.area} yet.` });
  }
  // your catches outside a counted encounter (shinies, gifts)
  for (const p of mine.pokemon.filter((p) => !pairedMine.has(p.id))) {
    pairs.push({ area: p.area, partnerArea: null, mine: p, theirs: null, state: 'unpaired', reason: 'Not part of a pair, so the soul link rules skip it.' });
  }
  return pairs;
}

export interface SoulLinkIssue {
  pokemonId: string; // your catch to fix
  kind: 'bury' | 'unusable' | 'box-together' | 'type-clause';
  text: string;
}

// what you need to fix in your own run, each with its reason. the app never changes your run by itself.
// `primaryType` gives a species' first type, for the type clause
export function soulLinkIssues(pairs: SoulPair[], rules: RunRules, primaryType: (species: string) => string | null): SoulLinkIssue[] {
  const issues: SoulLinkIssue[] = [];
  for (const pair of pairs) {
    const { mine, theirs } = pair;
    if (!mine || gone(mine.status)) continue;
    if (pair.state === 'dead' && theirs) {
      issues.push({ pokemonId: mine.id, kind: 'bury', text: `${nameOf(mine)} must be buried: its partner ${nameOf(theirs)} ${lost(theirs)}.` });
    } else if (pair.state === 'broken' && mine.status === 'party') {
      issues.push({ pokemonId: mine.id, kind: 'unusable', text: `${nameOf(mine)} can't be used: ${pair.reason.replace(/, so this pair can't be used\.$/, '.')}` });
    } else if (pair.state === 'alive' && theirs && (mine.status === 'party') !== (theirs.status === 'party')) {
      issues.push({
        pokemonId: mine.id, kind: 'box-together',
        text: mine.status === 'party'
          ? `${nameOf(mine)} is in your party but its partner ${nameOf(theirs)} is boxed.`
          : `${nameOf(mine)} is boxed but its partner ${nameOf(theirs)} is in the party.`,
      });
    }
  }

  const clause = rules.typeClause ?? 'off';
  if (clause !== 'off') {
    // every living party pokemon in play: yours, plus your partner's when the clause covers both parties
    const inParty = pairs.filter((p) => p.state === 'alive' && p.mine?.status === 'party');
    const seen = new Map<string, string>(); // type -> who has it
    if (clause === 'both') {
      for (const p of pairs) {
        if (p.theirs?.status === 'party' && p.state === 'alive') {
          const type = primaryType(p.theirs.species);
          if (type && !seen.has(type)) seen.set(type, `${nameOf(p.theirs)} (partner)`);
        }
      }
    }
    for (const p of inParty) {
      const type = primaryType(p.mine!.species);
      if (!type) continue;
      const other = seen.get(type);
      // shortcut: a pair whose own two pokemon share a type isn't flagged; check it if a group's rules need it
      if (other && other !== `${nameOf(p.theirs!)} (partner)`) {
        issues.push({ pokemonId: p.mine!.id, kind: 'type-clause', text: `Type clause: ${nameOf(p.mine!)} and ${other} are both ${type} types.` });
      } else if (!other) {
        seen.set(type, nameOf(p.mine!));
      }
    }
  }
  return issues;
}

// boss prep for a soul link run: a pick brings its pair along, so each pick says what the partner brings, and the
// type clause decides the six (a pick repeating an earlier pick's primary type, or its partner's with 'both',
// makes way for the next best). `primaryType` gives a species' first type, for the partner's half
export function soulLinkPrep(
  result: BossPrepResult, pairs: SoulPair[], rules: RunRules, partner: string, primaryType: (species: string) => string | null,
): BossPrepResult {
  if (!rules.soulLink) return result;
  const pairOf = new Map(pairs.flatMap((p) => (p.state === 'alive' && p.mine && p.theirs ? [[p.mine.id, p.theirs] as const] : [])));
  const clause = rules.typeClause ?? 'off';
  const picks: PrepPick[] = [];
  const others: PrepPick[] = [];
  const typeHolder = new Map<string, string>(); // primary type -> the pick (or partner half) that has it
  for (const pick of [...result.picks, ...result.others]) { // already best first
    const theirs = pairOf.get(pick.id);
    const notes = theirs ? [...pick.notes, `Paired with ${partner}'s ${nameOf(theirs)}: they bring it too${theirs.status === 'box' ? " (it's in their box now)" : ''}.`] : pick.notes;
    const types = clause === 'off' ? [] : [
      { type: pick.types[0], who: pick.name },
      ...(clause === 'both' && theirs ? [{ type: primaryType(theirs.species), who: `${partner}'s ${nameOf(theirs)}` }] : []),
    ].filter((t): t is { type: string; who: string } => !!t.type);
    const clash = types.find((t) => typeHolder.has(t.type));
    if (picks.length < BOSS_PREP_RULES.pick && !clash) {
      picks.push({ ...pick, notes });
      for (const t of types) typeHolder.set(t.type, t.who);
    } else {
      others.push({ ...pick, notes, ...(clash && picks.length < BOSS_PREP_RULES.pick ? { leftOut: `type clause: ${typeHolder.get(clash.type)} is ${clash.type[0].toUpperCase()}${clash.type.slice(1)} too` } : {}) });
    }
  }
  return { ...result, picks, others };
}

export type PartnerUpdate = 'own' | 'new' | 'newer' | 'older' | 'switch';

// what importing a code means: your own code, a first partner, a newer or older code from the same partner,
// or a code from a different run (the app asks before switching partners)
export function partnerUpdate(current: RunPartner | null, code: ShareSnapshot, myRunId: string): PartnerUpdate {
  if (code.runId === myRunId) return 'own';
  if (!current) return 'new';
  if (current.partnerRunId !== code.runId) return 'switch';
  return code.sentAt > current.changedAt ? 'newer' : 'older';
}

// ---------- live sync rooms ----------

// 32 letters and digits without look-alikes (no I, O, 0, 1), so a code read out loud or retyped still works.
// must match the relay's ROOM_CODE pattern
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_LENGTH = 10;

// a new random room code. 256 is a multiple of 32, so every letter is equally likely
export function newRoomCode(): string {
  return [...crypto.getRandomValues(new Uint8Array(ROOM_LENGTH))].map((b) => ROOM_ALPHABET[b % 32]).join('');
}

// a typed or pasted room code, cleaned up, or null when it isn't one
export function readRoomCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === ROOM_LENGTH && [...code].every((c) => ROOM_ALPHABET.includes(c)) ? code : null;
}
