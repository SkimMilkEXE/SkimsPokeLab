import { Run, RunPokemon } from '../core/models';

// shared fixtures for run repository tests

export function makeRun(id: string, overrides: Partial<Run> = {}): Run {
  return {
    id,
    name: `Run ${id}`,
    game: 'emerald',
    rules: { dupes: true, shiny: true, species: false, setMode: false },
    status: 'active',
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

export function makeCatch(id: string, runId: string, overrides: Partial<RunPokemon> = {}): RunPokemon {
  return {
    id,
    runId,
    species: 'Mudkip',
    nickname: 'Mud',
    level: 5,
    area: 'Route 101',
    shiny: false,
    status: 'box',
    partySlot: null,
    diedAt: null,
    diedTo: null,
    set: null,
    caughtAt: 1000,
    ...overrides,
  };
}
