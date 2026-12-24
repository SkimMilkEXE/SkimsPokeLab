import { BossFile, bossProblems } from './bosses';
import emerald from '../../../data/games/emerald/bosses.json';
import platinum from '../../../data/games/platinum/bosses.json';
import blackWhite2 from '../../../data/games/black-2-white-2/bosses.json';
import renegadePlatinum from '../../../data/games/renegade-platinum/bosses.json';
import runAndBun from '../../../data/games/run-and-bun/bosses.json';
import emeraldKaizo from '../../../data/games/emerald-kaizo/bosses.json';
import risingRuby from '../../../data/games/rising-ruby/bosses.json';
import sinkingSapphire from '../../../data/games/sinking-sapphire/bosses.json';
import blazeBlack from '../../../data/games/blaze-black/bosses.json';
import voltWhite from '../../../data/games/volt-white/bosses.json';
import stormSilver from '../../../data/games/storm-silver/bosses.json';
import sacredGold from '../../../data/games/sacred-gold/bosses.json';
import radicalRed from '../../../data/games/radical-red/bosses.json';
import pokemon from '../../assets/data/pokemon.json';
import { Dex } from '@pkmn/sim';
import { toID } from './names';

const SPECIES = new Set(pokemon.flatMap((p) => (p.showdown ? [toID(p.showdown)] : [])));

// shortcut: each new data/games file is listed here by hand; switch to a glob if the list gets long
const FILES: Record<string, BossFile> = {
  emerald: emerald as BossFile,
  platinum: platinum as BossFile,
  'black-2-white-2': blackWhite2 as BossFile,
  'renegade-platinum': renegadePlatinum as BossFile,
  'run-and-bun': runAndBun as BossFile,
  'emerald-kaizo': emeraldKaizo as BossFile,
  'rising-ruby': risingRuby as BossFile,
  'sinking-sapphire': sinkingSapphire as BossFile,
  'blaze-black': blazeBlack as BossFile,
  'volt-white': voltWhite as BossFile,
  'storm-silver': stormSilver as BossFile,
  'sacred-gold': sacredGold as BossFile,
  'radical-red': radicalRed as BossFile,
};

describe('data/games bosses files', () => {
  for (const [folder, file] of Object.entries(FILES)) {
    it(`${folder} is valid and matches its folder`, () => {
      expect(bossProblems(file)).toEqual([]);
      expect(file.game).toBe(folder);
      expect(file.bosses.filter((b) => b.kind === 'gym').length).toBeGreaterThanOrEqual(8); // hgss hacks have kanto's too
    });

    it(`${folder} boss teams use real species names`, () => {
      const unknown = file.bosses.flatMap((b) => (b.team ?? []).filter((p) => !SPECIES.has(toID(p.species))).map((p) => `${b.id}: ${p.species}`));
      expect(unknown).toEqual([]);
      expect(file.bosses.every((b) => b.team?.length)).toBe(true);
    });

    it(`${folder} boss moves, where a source lists them, are real moves`, () => {
      const unknown = file.bosses.flatMap((b) =>
        (b.team ?? []).flatMap((p) => (p.moves ?? []).filter((m) => !Dex.moves.get(m).exists).map((m) => `${b.id}: ${p.species} ${m}`)));
      expect(unknown).toEqual([]);
    });
  }
});

describe('bossProblems', () => {
  it('reports bad types, levels, order and sources', () => {
    const bad: BossFile = {
      game: 'x', verified: true, sources: ['http://example.com'],
      bosses: [
        { id: 'a', name: 'A', kind: 'champion', types: [], aceLevel: 50 },
        { id: 'a', name: 'B', kind: 'gym', types: ['sound'], aceLevel: 101 },
        { id: 'c', name: 'C', kind: 'champion', types: [], aceLevel: 50, team: [{ species: 'Mew', level: 0 }, { species: 'Mew', level: 48 }] },
      ],
    };
    expect(bossProblems(bad)).toEqual([
      'every file needs https source urls',
      'a: duplicate id',
      'a: gym comes after a later stage',
      'a: unknown type sound',
      "a: level 101 isn't 1-100",
      'a: gym without a badge',
      "c: Mew level 0 isn't 1-100",
      "c: highest team level 48 doesn't match aceLevel 50",
    ]);
  });

  it('lets unverified imported files keep their source order and skip badges', () => {
    const imported: BossFile = {
      game: 'x', verified: false, sources: ['https://example.com'],
      bosses: [
        { id: 'lance', name: 'Lance', kind: 'champion', types: [], aceLevel: 50 },
        { id: 'brock', name: 'Brock', kind: 'gym', types: ['rock'], aceLevel: 60 },
      ],
    };
    expect(bossProblems(imported)).toEqual([]);
  });
});
