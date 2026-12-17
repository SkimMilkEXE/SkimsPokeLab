import { gameMoves, GameLearnsetFile, learnLabels, levelUpMoves, newestGenWithData, parseSource } from './learnsets';

describe('parseSource', () => {
  it('reads generation, method and level', () => {
    expect(parseSource('9L27')).toEqual({ gen: 9, method: 'level', level: 27 });
    expect(parseSource('8M')).toEqual({ gen: 8, method: 'machine', level: null });
    expect(parseSource('4S1')).toEqual({ gen: 4, method: 'event', level: null });
    expect(parseSource('7V')).toEqual({ gen: 7, method: 'other', level: null });
    expect(parseSource('nonsense')).toBeNull();
  });
});

describe('learnLabels', () => {
  it('lists methods for one generation only, lowest level first', () => {
    expect(learnLabels(['9L27', '9L1', '9M', '8L27', '9E'], 9)).toEqual({ labels: ['Lv 1', 'TM', 'Egg'], level: 1 });
    expect(learnLabels(['8T', '7T'], 9)).toEqual({ labels: [], level: null });
  });
});

describe('newestGenWithData', () => {
  it('finds the latest generation at or below the target', () => {
    expect(newestGenWithData([['8L1', '7M'], ['8E']], 9)).toBe(8);
    expect(newestGenWithData([['9M']], 3)).toBeNull();
  });
});

describe('gameMoves', () => {
  const file: GameLearnsetFile = {
    moves: ['Absorb', 'Pound', 'Cut', 'Leer'],
    machines: { 2: 'HM01' },
    pokemon: [[252, { L: [[1, 1], [3, 3], [0, 6]], M: [2], E: [0], O: [1] }]],
  };

  it('labels each move with every way the game teaches it', () => {
    expect(gameMoves(file, 252)).toEqual([
      { name: 'Pound', labels: ['Lv 1'], level: 1 }, // the "other" row is dropped: already learned by level
      { name: 'Leer', labels: ['Lv 3'], level: 3 },
      { name: 'Absorb', labels: ['Lv 6', 'Egg'], level: 6 },
      { name: 'Cut', labels: ['HM01'], level: null },
    ]);
  });

  it('is null for a pokemon the game has no data for', () => {
    expect(gameMoves(file, 1)).toBeNull();
  });
});

describe('levelUpMoves', () => {
  const file = {
    moves: ['Tackle', 'Growl', 'Water Gun', 'Mud-Slap', 'Bide', 'Foresight'],
    machines: {},
    pokemon: [[258, { L: [[0, 1], [1, 1], [2, 6], [3, 10], [4, 15], [5, 19], [0, 20]], M: [3] }]] as [number, { L: [number, number][]; M: number[] }][],
  };

  it('takes the last four level-up moves at or below the level', () => {
    expect(levelUpMoves(file, 258, 15)).toEqual(['Growl', 'Water Gun', 'Mud-Slap', 'Bide']);
    expect(levelUpMoves(file, 258, 5)).toEqual(['Tackle', 'Growl']);
  });

  it('counts a move learned again at its later level', () => {
    expect(levelUpMoves(file, 258, 20)).toEqual(['Mud-Slap', 'Bide', 'Foresight', 'Tackle']);
  });

  it('is empty for a pokemon the file lacks', () => {
    expect(levelUpMoves(file, 1, 50)).toEqual([]);
  });
});
