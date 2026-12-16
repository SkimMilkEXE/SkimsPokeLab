import { Dex } from '@pkmn/sim';
import { chartFromShowdown } from './analysis';
import { autoBuild, BuildInput, BuildMove, pickMoves, shuffle } from './auto-build';

const chart = chartFromShowdown(Dex.forGen(9).types.all().filter((t) => !t.isNonstandard));

const move = (name: string, type: string, category: BuildMove['category'], power: number, extra: Partial<BuildMove> = {}): BuildMove =>
  ({ name, type, category, power, accuracy: 100, level: 1, drawback: false, ...extra });

// a garchomp-like physical dragon/ground attacker
const input = (over: Partial<BuildInput> = {}): BuildInput => ({
  base: { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
  types: ['dragon', 'ground'],
  level: 100,
  mode: 'competitive',
  gen: 9,
  chart,
  items: ['Leftovers', 'Life Orb'],
  requiredItem: null,
  moves: [
    move('Earthquake', 'ground', 'Physical', 100),
    move('Outrage', 'dragon', 'Physical', 120),
    move('Dragon Claw', 'dragon', 'Physical', 80),
    move('Stone Edge', 'rock', 'Physical', 100, { accuracy: 80 }),
    move('Fire Fang', 'fire', 'Physical', 65, { accuracy: 95 }),
    move('Draco Meteor', 'dragon', 'Special', 130, { accuracy: 90 }),
    move('Giga Impact', 'normal', 'Physical', 150, { drawback: true }),
    move('Swords Dance', 'normal', 'Status', 0),
    move('Focus Punch', 'fighting', 'Physical', 150),
  ],
  ...over,
});

describe('auto-build', () => {
  it('picks stab first, then coverage, and skips status, drawback and awkward moves', () => {
    const moves = pickMoves(input(), 'Physical');
    expect(moves).toEqual(['Earthquake', 'Outrage', 'Stone Edge', 'Fire Fang']);
  });

  it('a playthrough only uses level-up moves it has reached', () => {
    const moves = pickMoves(input({
      mode: 'normal',
      level: 30,
      moves: [move('Dig', 'ground', 'Physical', 80, { level: 25 }), move('Earthquake', 'ground', 'Physical', 100, { level: 48 }), move('Crunch', 'dark', 'Physical', 80, { level: null })],
    }), 'Physical');
    expect(moves).toEqual(['Dig']);
  });

  it('fast attackers run max speed and life orb, slow ones bulk and leftovers', () => {
    const fast = autoBuild(input());
    expect(fast.nature).toBe('Jolly');
    expect(fast.evs).toEqual({ hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 });
    expect(fast.item).toBe('Life Orb');

    const slow = autoBuild(input({ base: { hp: 100, atk: 50, def: 80, spa: 120, spd: 90, spe: 40 } }));
    expect(slow.nature).toBe('Modest');
    expect(slow.evs).toEqual({ hp: 252, atk: 0, def: 0, spa: 252, spd: 4, spe: 0 });
    expect(slow.item).toBe('Leftovers');
  });

  it('follows the generation and the mode', () => {
    const gen2 = autoBuild(input({ gen: 2, items: ['Leftovers'] }));
    expect(gen2.nature).toBeNull();
    expect(gen2.evs?.spe).toBe(252);
    expect(gen2.item).toBe('Leftovers');
    expect(autoBuild(input({ gen: 1, items: [] })).item).toBeNull();

    const normal = autoBuild(input({ mode: 'normal' }));
    expect(normal.nature).toBe('Jolly');
    expect(normal.evs).toBeNull();
    expect(normal.item).toBeUndefined();
  });

  it('a form that needs an item always holds it', () => {
    expect(autoBuild(input({ requiredItem: 'Cornerstone Mask' })).item).toBe('Cornerstone Mask');
    expect(autoBuild(input({ mode: 'normal', requiredItem: 'Griseous Orb' })).item).toBe('Griseous Orb');
  });

  it('shuffles without losing or repeating anything', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = shuffle([1, 2, 3, 4, 5, 6], random);
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
