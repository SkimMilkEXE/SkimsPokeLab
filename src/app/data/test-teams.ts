import { Team, TeamMember } from '../core/models';

// small fixtures shared by the repository tests

export function makeMember(slot: number, species = 'Pikachu'): TeamMember {
  return {
    slot,
    species,
    nickname: null,
    level: 50,
    item: 'Light Ball',
    ability: 'Static',
    nature: 'Timid',
    teraType: 'Electric',
    moves: ['Thunderbolt', 'Volt Switch', 'Grass Knot', 'Protect'],
    evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
    ivs: { hp: 31, atk: 0, def: 31, spa: 31, spd: 31, spe: 31 },
    shiny: false,
  };
}

export function makeTeam(id: string, overrides: Partial<Team> = {}): Team {
  return {
    id,
    name: `Team ${id}`,
    mode: 'competitive',
    format: 'gen9vgc2025regh',
    game: null,
    runId: null,
    folderId: null,
    createdAt: 1000,
    updatedAt: 1000,
    members: [makeMember(0), makeMember(1, 'Garchomp')],
    ...overrides,
  };
}
