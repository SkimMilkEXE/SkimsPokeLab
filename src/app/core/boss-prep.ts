import { effectiveness, TypeChart } from './analysis';
import { CalcLib, calcKnows, calcMoves, CalcRow, CalcSide, calcSpeed } from './calc';
import { TeamMember } from './models';
import { HackPatch } from './rom-hacks';

// nuzlocke boss prep (plan 4.3, milestone 9): scores each living pokemon against the next boss's real team.
// your attacks use real damage calcs; the boss's attacks use real calcs only for pokemon whose moves are in the
// data, otherwise their own types stand in, marked as an estimate. plain data in and out, so it runs in the calc worker

// every rule and weight in one place
export const BOSS_PREP_RULES = {
  pick: 6,
  tips: 3, // encounter tips shown
  areasAhead: 5, // how many unlogged areas the tips look at
  twoHit: 50, // min roll %: a guaranteed 2HKO
  ohko: 100,
  points: {
    ohko: 3, // you knock it out in one hit
    twoHit: 2, // in two
    survives: 1.5, // its best known move does under half
    ohkoed: -3, // its best known move can knock you out
    twoHitTaken: -1, // or take you out in two
    resists: 1, // estimate: every type it has does little to you
    weak: -1.5, // estimate: one of its types hits you super effectively
    faster: 0.5,
  },
};

export interface PrepCandidate {
  id: string;
  name: string;
  member: TeamMember; // moves set on the team screen, or assumed ones
  types: string[];
  movesAssumed: boolean; // moves are its last level-up moves, not ones you set
}

export interface PrepBossPokemon {
  species: string;
  level: number;
  types: string[];
  moves?: string[]; // only when a source lists them
}

export interface BossPrepRequest {
  kind: 'boss-prep';
  gen: number;
  boss: string; // "Roxanne"
  cap: number | null;
  team: PrepBossPokemon[];
  candidates: PrepCandidate[];
  chart: TypeChart;
  patch?: HackPatch | null; // rom hack stat, type and move changes
}

export interface PrepPick {
  id: string;
  name: string;
  score: number;
  strengths: string[]; // "2HKOs Nosepass with Water Gun (54-64%)"
  dangers: string[]; // "Nosepass's Rock Tomb can knock it out (up to 110%)", "Weak to Nosepass's Rock type (estimate)"
  notes: string[]; // assumed moves, over the level cap
  types: string[];
  leftOut?: string; // why a rule kept it out of the six (soul link type clause)
}

// a wild pokemon worth catching next, from boss prep run on what the next areas hold
export interface EncounterTip {
  area: string;
  pick: PrepPick;
}

export interface BossPrepResult {
  picks: PrepPick[]; // best first, at most BOSS_PREP_RULES.pick
  others: PrepPick[];
  movesKnown: number; // boss pokemon with real moves
}

const NO_SCREENS = { reflect: false, lightScreen: false };
const FIELD = { weather: null, terrain: null, doubles: false, crit: false };
const side = (member: TeamMember, patch?: HackPatch | null): CalcSide => ({ member, tera: false, screens: NO_SCREENS, patch });
const best = (rows: CalcRow[], by: 'min' | 'max') => rows.filter((r) => r.kind === 'damage').sort((a, b) => b[by] - a[by])[0] ?? null;
const range = (row: CalcRow) => `${row.min}-${row.max}%`;

// a boss pokemon as the calc sees it: no evs and perfect ivs, the toughest it could be
export function bossMember(p: PrepBossPokemon, slot = 0): TeamMember {
  return {
    slot, species: p.species, nickname: null, level: p.level, item: null, ability: null, nature: null, teraType: null,
    moves: p.moves ?? [],
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    shiny: false,
  };
}

export function bossPrep(lib: CalcLib, req: BossPrepRequest): BossPrepResult {
  const P = BOSS_PREP_RULES.points;
  const team = req.team.filter((p) => calcKnows(lib, req.gen, p.species));
  const scored = req.candidates
    .filter((c) => calcKnows(lib, req.gen, c.member.species))
    .map((c): PrepPick => {
      const pick: PrepPick = { id: c.id, name: c.name, score: 0, strengths: [], dangers: [], notes: [], types: c.types };
      const speed = calcSpeed(lib, req.gen, side(c.member, req.patch));
      let outsped = 0;

      for (const [i, foe] of team.entries()) {
        const foeMember = bossMember(foe, i);

        // your attack, always a real calc
        const dealt = best(calcMoves(lib, req.gen, side(c.member, req.patch), side(foeMember, req.patch), FIELD), 'min');
        if (dealt && dealt.min >= BOSS_PREP_RULES.ohko) {
          pick.score += P.ohko;
          pick.strengths.push(`OHKOs ${foe.species} with ${dealt.move} (${range(dealt)})`);
        } else if (dealt && dealt.min >= BOSS_PREP_RULES.twoHit) {
          pick.score += P.twoHit;
          pick.strengths.push(`2HKOs ${foe.species} with ${dealt.move} (${range(dealt)})`);
        }

        // its attack: a real calc when its moves are known, else its types
        if (foe.moves?.length) {
          const taken = best(calcMoves(lib, req.gen, side(foeMember, req.patch), side(c.member, req.patch), FIELD), 'max');
          if (taken && taken.max >= BOSS_PREP_RULES.ohko) {
            pick.score += P.ohkoed;
            pick.dangers.push(`${foe.species}'s ${taken.move} can knock it out (${range(taken)})`);
          } else if (taken && taken.max >= BOSS_PREP_RULES.twoHit) {
            pick.score += P.twoHitTaken;
            pick.dangers.push(`${foe.species}'s ${taken.move} can 2HKO it (${range(taken)})`);
          } else {
            pick.score += P.survives;
            pick.strengths.push(taken ? `Takes at most ${taken.max}% from ${foe.species}'s ${taken.move}` : `${foe.species} can't damage it`);
          }
        } else {
          const hits = foe.types.map((t) => ({ t, x: effectiveness(req.chart, t, c.types, c.member.ability, req.gen) }));
          const weak = hits.filter((h) => h.x > 1);
          if (weak.length) {
            pick.score += P.weak;
            pick.dangers.push(`Weak to ${foe.species}'s ${weak.map((h) => title(h.t)).join('/')} type (estimate, its moves aren't known)`);
          } else if (hits.every((h) => h.x < 1)) {
            pick.score += P.resists;
            pick.strengths.push(`Resists ${foe.species}'s ${foe.types.map(title).join('/')} type (estimate)`);
          }
        }

        if (speed > calcSpeed(lib, req.gen, side(foeMember, req.patch))) {
          pick.score += P.faster;
          outsped++;
        }
      }

      if (team.length && outsped === team.length) pick.strengths.push(`Faster than all of ${req.boss}'s team`);
      if (req.cap !== null && c.member.level > req.cap) pick.notes.push(`Lv ${c.member.level} is over the level cap (${req.cap})`);
      if (c.movesAssumed) pick.notes.push(`Moves assumed from its level-up moves: ${c.member.moves.join(', ') || 'none'}. Set real ones on the Team screen.`);
      pick.score = Math.round(pick.score * 10) / 10;
      pick.strengths = merged(pick.strengths);
      pick.dangers = merged(pick.dangers);
      return pick;
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  return {
    picks: scored.slice(0, BOSS_PREP_RULES.pick),
    others: scored.slice(BOSS_PREP_RULES.pick),
    movesKnown: team.filter((p) => p.moves?.length).length,
  };
}

// the same line for two identical boss pokemon (roxanne's two geodude) shows once, counted
function merged(lines: string[]): string[] {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].map(([line, n]) => (n > 1 ? `${line} (x${n})` : line));
}

const title = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);
