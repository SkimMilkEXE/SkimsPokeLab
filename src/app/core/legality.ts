import { TeamMember } from './models';

// showdown's validator names each pokemon by its nickname, or its species when there's none
export const validatorName = (m: TeamMember): string => m.nickname || m.species;

export interface TeamProblems {
  bySlot: Map<number, string[]>;
  team: string[]; // problems about the whole team, like species clause
}

// splits validator messages between the members they're about. a message is about a member when it starts
// with that member's name followed by a space, an apostrophe or a bracket ("Mew can't" never matches "Mewtwo")
export function problemsByMember(problems: string[], members: TeamMember[]): TeamProblems {
  const bySlot = new Map<number, string[]>();
  const team: string[] = [];
  for (const problem of problems) {
    const owners = members.filter((m) => {
      const name = validatorName(m);
      return problem.startsWith(name) && /^[ '(]/.test(problem.slice(name.length));
    });
    if (!owners.length) team.push(problem);
    for (const m of owners) bySlot.set(m.slot, [...(bySlot.get(m.slot) ?? []), problem]);
  }
  return { bySlot, team };
}
