import { StatTable, Team, TeamMember, TeamMode } from './models';

// building and editing team members, plus showdown-style stat text

export const STAT_LABELS: Record<keyof StatTable, string> = {
  hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe',
};

// a fresh member: competitive defaults to showdown's level 100, a playthrough to a mid-game 50
export function newMember(slot: number, species: string, ability: string | null, mode: TeamMode): TeamMember {
  return {
    slot,
    species,
    nickname: null,
    level: mode === 'competitive' ? 100 : 50,
    item: null,
    ability,
    nature: null,
    teraType: null,
    moves: [],
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    shiny: false,
  };
}

// a new pokemon gets a fresh set (moves, evs, item and nature belong to the old one); only slot and level stay
export function changeSpecies(member: TeamMember, species: string, ability: string | null): TeamMember {
  return { ...newMember(member.slot, species, ability, 'competitive'), level: member.level };
}

// inserts or replaces the member in its slot, keeping slot order
export function setMember(team: Team, member: TeamMember): Team {
  const members = [...team.members.filter((m) => m.slot !== member.slot), member].sort((a, b) => a.slot - b.slot);
  return { ...team, members };
}

export function removeMember(team: Team, slot: number): Team {
  return { ...team, members: team.members.filter((m) => m.slot !== slot) };
}

// "252 Atk / 4 SpD / 252 Spe", the way showdown writes evs; empty when nothing is invested
export function formatEvs(evs: StatTable): string {
  return (Object.keys(STAT_LABELS) as (keyof StatTable)[])
    .filter((stat) => evs[stat] > 0)
    .map((stat) => `${evs[stat]} ${STAT_LABELS[stat]}`)
    .join(' / ');
}
