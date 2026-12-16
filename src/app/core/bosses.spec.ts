import { BossFile, bossProblems } from './bosses';
import emerald from '../../../data/games/emerald/bosses.json';
import platinum from '../../../data/games/platinum/bosses.json';
import blackWhite2 from '../../../data/games/black-2-white-2/bosses.json';

// shortcut: each new data/games file is listed here by hand; switch to a glob if the list gets long
const FILES: Record<string, BossFile> = {
  emerald: emerald as BossFile,
  platinum: platinum as BossFile,
  'black-2-white-2': blackWhite2 as BossFile,
};

describe('data/games bosses files', () => {
  for (const [folder, file] of Object.entries(FILES)) {
    it(`${folder} is valid and matches its folder`, () => {
      expect(bossProblems(file)).toEqual([]);
      expect(file.game).toBe(folder);
      expect(file.bosses.filter((b) => b.kind === 'gym').length).toBe(8);
    });
  }
});

describe('bossProblems', () => {
  it('reports bad types, levels, order and sources', () => {
    const bad: BossFile = {
      game: 'x', verified: false, sources: ['http://example.com'],
      bosses: [
        { id: 'a', name: 'A', kind: 'champion', types: [], aceLevel: 50 },
        { id: 'a', name: 'B', kind: 'gym', types: ['sound'], aceLevel: 101 },
      ],
    };
    expect(bossProblems(bad)).toEqual([
      'every file needs https source urls',
      'a: duplicate id',
      'a: gym comes after a later stage',
      'a: unknown type sound',
      "a: level 101 isn't 1-100",
      'a: gym without a badge',
    ]);
  });
});
