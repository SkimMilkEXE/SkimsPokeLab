import { learnLabels, newestGenWithData, parseSource } from './learnsets';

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
