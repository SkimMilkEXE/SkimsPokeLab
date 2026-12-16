import { coverage, matchupGrid, TypeChart } from './analysis';

// the team screen's issue cards: type-only checks with the members or types that cause each one

export interface IssueMember {
  name: string;
  types: string[]; // lowercase, like the type chart
  ability: string | null;
}

export interface TeamIssue {
  kind: 'shared-weakness' | 'stab-gap';
  severity: 'warning' | 'improvement';
  title: string;
  detail: string;
  types: string[]; // lowercase: the attacking type for a weakness, the missed types for a gap
  members: string[]; // names of the members it hits (weaknesses only)
}

// a weakness is shared when this many members are weak to one type, or fewer with nothing on the team resisting it
export const ISSUE_RULES = { sharedWeak: 3, unresistedWeak: 2 };

const label = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);

// worst first: shared weaknesses by how many members they hit, then gaps in what the members' own types hit
export function teamIssues(chart: TypeChart, members: IssueMember[], gen: number, rules = ISSUE_RULES): TeamIssue[] {
  if (members.length < 2) return [];

  const weaknesses = matchupGrid(chart, members, gen)
    .filter((r) => r.weak >= rules.sharedWeak || (r.weak >= rules.unresistedWeak && r.resist === 0))
    .sort((a, b) => b.weak - a.weak || a.resist - b.resist)
    .map((r): TeamIssue => ({
      kind: 'shared-weakness',
      severity: 'warning',
      title: `Shared ${label(r.attack)} weakness`,
      detail: `${r.weak} members are weak to ${label(r.attack)} attacks, and ${
        r.resist ? `only ${r.resist} ${r.resist === 1 ? 'resists' : 'resist'} them` : 'none resist them'
      }.`,
      types: [r.attack],
      members: members.filter((_, i) => r.multipliers[i] > 1).map((m) => m.name),
    }));

  // stab: same-type attack bonus, so the members' own types are the attacks they hit hardest with
  const gaps = coverage(chart, members.flatMap((m) => m.types)).filter((c) => c.best <= 1).map((c) => c.defending);
  const stabGap: TeamIssue[] = gaps.length
    ? [{
      kind: 'stab-gap',
      severity: 'improvement',
      title: 'STAB coverage gaps',
      detail: `The members' own types don't hit ${gaps.length} ${gaps.length === 1 ? 'type' : 'types'} super-effectively.`,
      types: gaps,
      members: [],
    }]
    : [];

  return [...weaknesses, ...stabGap];
}
