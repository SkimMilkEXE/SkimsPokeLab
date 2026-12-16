import { CalcLib, calcKnows, calcMoves, CalcRow, CalcSide, calcSpeed } from './calc';
import { TeamMember } from './models';
import { toID } from './names';

// threat check (plan 6.2 B): the format's most used pokemon, each with its common set, calculated both ways
// against every member. plain data in and out, so it runs in the calc worker

// every rule in one place
export const THREAT_RULES = {
  count: 40, // how many of the most used pokemon to check
  safeSwitch: 50, // a member switches in safely when the threat's best move does at most this % (max roll)
  twoHit: 50, // a member answers it when one of its moves does at least this % (min roll): a guaranteed 2HKO
  fixes: 3, // smogon checks shown under "fix it"
};

export interface ThreatInput {
  member: TeamMember; // its common set
  usagePct: number;
  counters: string[]; // smogon's checks and counters, best first
}

// what the calc worker is sent
export interface ThreatRequest {
  gen: number;
  team: TeamMember[];
  threats: ThreatInput[];
  doubles: boolean;
}

export interface Matchup {
  name: string; // the member's nickname or species
  taken: { move: string; min: number; max: number } | null; // the threat's strongest move against this member
  dealt: { move: string; min: number; max: number } | null; // this member's strongest move against the threat
  faster: boolean | null; // member outspeeds it; null on a speed tie
}

export interface ThreatResult {
  species: string;
  usagePct: number;
  isThreat: boolean;
  matchups: Matchup[];
  switchIns: string[];
  answers: string[]; // members that 2HKO it
  smogonAnswers: string[]; // members in smogon's checks and counters list for it
  reasons: string[];
  fixes: string[]; // smogon checks not on the team
}

const NO_SCREENS = { reflect: false, lightScreen: false };
const side = (member: TeamMember): CalcSide => ({ member, tera: false, screens: NO_SCREENS });
const strongest = (rows: CalcRow[], by: 'min' | 'max') =>
  rows.filter((r) => r.kind === 'damage').sort((a, b) => b[by] - a[by])[0] ?? null;
const pick = (row: CalcRow | null) => (row ? { move: row.move, min: row.min, max: row.max } : null);
const nameOf = (m: TeamMember) => m.nickname || m.species;

export function threatCheck(lib: CalcLib, gen: number, team: TeamMember[], threats: ThreatInput[], doubles: boolean): ThreatResult[] {
  const field = { weather: null, terrain: null, doubles, crit: false };
  const members = team.filter((m) => calcKnows(lib, gen, m.species));
  const onTeam = new Set(team.map((m) => toID(m.species)));

  return threats
    .filter((t) => calcKnows(lib, gen, t.member.species) && !onTeam.has(toID(t.member.species)))
    .map((t): ThreatResult => {
      const threatSpeed = calcSpeed(lib, gen, side(t.member));
      const matchups = members.map((m): Matchup => {
        const speed = calcSpeed(lib, gen, side(m));
        return {
          name: nameOf(m),
          taken: pick(strongest(calcMoves(lib, gen, side(t.member), side(m), field), 'max')),
          dealt: pick(strongest(calcMoves(lib, gen, side(m), side(t.member), field), 'min')),
          faster: speed === threatSpeed ? null : speed > threatSpeed,
        };
      });

      const switchIns = matchups.filter((m) => !m.taken || m.taken.max <= THREAT_RULES.safeSwitch).map((m) => m.name);
      const answers = matchups.filter((m) => m.dealt && m.dealt.min >= THREAT_RULES.twoHit).map((m) => m.name);
      const counterIds = t.counters.map(toID);
      const smogonAnswers = team.filter((m) => counterIds.includes(toID(m.species))).map(nameOf);
      const smogonMiss = t.counters.length > 0 && !smogonAnswers.length;

      const reasons: string[] = [];
      const hurt = matchups.filter((m) => m.taken && m.taken.max > THREAT_RULES.safeSwitch);
      if (hurt.length) {
        const worst = [...hurt].sort((a, b) => (b.taken?.max ?? 0) - (a.taken?.max ?? 0))[0];
        reasons.push(`${hurt.length} of your ${matchups.length} take over ${THREAT_RULES.safeSwitch}% from it ` +
          `(worst: ${worst.taken?.move} does ${worst.taken?.min}–${worst.taken?.max}% to ${worst.name})`);
      }
      if (switchIns.length) reasons.push(`Switches in safely: ${switchIns.join(', ')}`);
      if (answers.length) {
        reasons.push(`2HKOed by ${answers.map((name) => {
          const d = matchups.find((m) => m.name === name)?.dealt;
          return `${name} (${d?.move} ${d?.min}–${d?.max}%)`;
        }).join(', ')}`);
      } else {
        reasons.push('Nobody on your team is sure to 2HKO it');
      }
      const faster = matchups.filter((m) => m.faster).length;
      reasons.push(faster ? `${faster} of yours outspeed it` : 'None of yours outspeed it');
      if (smogonAnswers.length) reasons.push(`Smogon lists ${smogonAnswers.join(', ')} as a check`);
      else if (smogonMiss) reasons.push("None of your team is in Smogon's checks and counters for it");

      return {
        species: t.member.species,
        usagePct: t.usagePct,
        // smogon's list only decides when the calcs leave a gap: a safe switch-in plus a sure 2HKO is an answer
        isThreat: (!switchIns.length && !answers.length) || (smogonMiss && (!switchIns.length || !answers.length)),
        matchups,
        switchIns,
        answers,
        smogonAnswers,
        reasons,
        fixes: t.counters.filter((c) => !onTeam.has(toID(c))).slice(0, THREAT_RULES.fixes),
      };
    })
    .sort((a, b) => Number(b.isThreat) - Number(a.isThreat) || b.usagePct - a.usagePct);
}
