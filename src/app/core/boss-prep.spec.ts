import * as lib from '@smogon/calc';
import { TypeChart } from './analysis';
import { BossPrepRequest, bossPrep, PrepCandidate } from './boss-prep';
import { newMember } from './members';

// just the matchups roxanne's team needs
const chart: TypeChart = {
  rock: { fire: 2, flying: 2, water: 1, ground: 0.5 },
  ground: { fire: 2, flying: 0, water: 1, rock: 2 },
  water: { rock: 2, ground: 2 },
  fire: { rock: 0.5, ground: 1 },
};

const mon = (id: string, species: string, level: number, types: string[], moves: string[], movesAssumed = false): PrepCandidate => ({
  id, name: species, types, movesAssumed, member: { ...newMember(0, species, null, 'nuzlocke'), level, moves },
});

const roxanne = (nosepassMoves?: string[]): BossPrepRequest => ({
  kind: 'boss-prep', gen: 3, boss: 'Roxanne', cap: 15, chart,
  team: [
    { species: 'Geodude', level: 12, types: ['rock', 'ground'] },
    { species: 'Geodude', level: 12, types: ['rock', 'ground'] },
    { species: 'Nosepass', level: 15, types: ['rock'], moves: nosepassMoves },
  ],
  candidates: [
    mon('a', 'Mudkip', 15, ['water'], ['Water Gun', 'Tackle']),
    mon('b', 'Torchic', 15, ['fire'], ['Ember', 'Scratch']),
    mon('c', 'Wingull', 17, ['water', 'flying'], ['Wing Attack'], true),
  ],
});

describe('bossPrep', () => {
  it('ranks the pokemon that beats the team first, with real calc numbers', () => {
    const result = bossPrep(lib, roxanne());
    expect(result.picks[0].name).toBe('Mudkip');
    expect(result.picks[0].strengths.some((s) => /KOs Geodude with Water Gun \(\d/.test(s))).toBe(true);
    expect(result.movesKnown).toBe(0);
  });

  it('estimates the boss side from types when its moves are unknown, and says so', () => {
    const torchic = bossPrep(lib, roxanne()).picks.find((p) => p.name === 'Torchic')!;
    expect(torchic.dangers).toContain("Weak to Nosepass's Rock type (estimate, its moves aren't known)");
    expect(torchic.dangers).toContain("Weak to Geodude's Rock/Ground type (estimate, its moves aren't known) (x2)"); // two geodude, one line
  });

  it('uses a real calc for a boss pokemon whose moves are known', () => {
    const result = bossPrep(lib, roxanne(['Rock Tomb']));
    expect(result.movesKnown).toBe(1);
    const torchic = result.picks.find((p) => p.name === 'Torchic')!;
    expect([...torchic.dangers, ...torchic.strengths].some((s) => s.includes('Rock Tomb'))).toBe(true);
    expect(torchic.dangers.some((s) => s.startsWith("Weak to Nosepass's"))).toBe(false);
  });

  it('notes assumed moves and a level over the cap', () => {
    const wingull = bossPrep(lib, roxanne()).picks.find((p) => p.name === 'Wingull')!;
    expect(wingull.notes[0]).toBe('Lv 17 is over the level cap (15)');
    expect(wingull.notes[1]).toContain('Moves assumed');
  });
});
