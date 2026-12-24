import { Encounter } from './encounters';
import { GameLearnsetFile } from './learnsets';
import { DexPokemon } from './dex';
import {
  applyEncounters, applyLearnsets, applySpecies, buildPatch, EncounterOverrides, hackVersion, HackManifest, MoveOverrides, SpeciesOverrides, validateManifest,
} from './rom-hacks';
import { GameVersion, groupGames } from './team-list';
import { toID } from './names';
import { Dex } from '@pkmn/sim';
import games from '../../assets/data/games.json';
import pokemon from '../../assets/data/pokemon.json';
import hacks from '../../../data/games/hacks.json';
import rpManifest from '../../../data/games/renegade-platinum/manifest.json';
import rpSpecies from '../../../data/games/renegade-platinum/species.json';
import rpMoves from '../../../data/games/renegade-platinum/moves.json';
import rpEncounters from '../../../data/games/renegade-platinum/encounters.json';
import runAndBunManifest from '../../../data/games/run-and-bun/manifest.json';
import runAndBunSpecies from '../../../data/games/run-and-bun/species.json';
import runAndBunMoves from '../../../data/games/run-and-bun/moves.json';
import runAndBunEncounters from '../../../data/games/run-and-bun/encounters.json';
import emeraldKaizoManifest from '../../../data/games/emerald-kaizo/manifest.json';
import emeraldKaizoSpecies from '../../../data/games/emerald-kaizo/species.json';
import emeraldKaizoMoves from '../../../data/games/emerald-kaizo/moves.json';
import emeraldKaizoEncounters from '../../../data/games/emerald-kaizo/encounters.json';
import inclementEmeraldManifest from '../../../data/games/inclement-emerald/manifest.json';
import inclementEmeraldSpecies from '../../../data/games/inclement-emerald/species.json';
import inclementEmeraldMoves from '../../../data/games/inclement-emerald/moves.json';
import inclementEmeraldEncounters from '../../../data/games/inclement-emerald/encounters.json';
import risingRubyManifest from '../../../data/games/rising-ruby/manifest.json';
import risingRubySpecies from '../../../data/games/rising-ruby/species.json';
import risingRubyMoves from '../../../data/games/rising-ruby/moves.json';
import risingRubyEncounters from '../../../data/games/rising-ruby/encounters.json';
import sinkingSapphireManifest from '../../../data/games/sinking-sapphire/manifest.json';
import sinkingSapphireSpecies from '../../../data/games/sinking-sapphire/species.json';
import sinkingSapphireMoves from '../../../data/games/sinking-sapphire/moves.json';
import sinkingSapphireEncounters from '../../../data/games/sinking-sapphire/encounters.json';
import blazeBlackManifest from '../../../data/games/blaze-black/manifest.json';
import blazeBlackSpecies from '../../../data/games/blaze-black/species.json';
import blazeBlackMoves from '../../../data/games/blaze-black/moves.json';
import blazeBlackEncounters from '../../../data/games/blaze-black/encounters.json';
import voltWhiteManifest from '../../../data/games/volt-white/manifest.json';
import voltWhiteSpecies from '../../../data/games/volt-white/species.json';
import voltWhiteMoves from '../../../data/games/volt-white/moves.json';
import voltWhiteEncounters from '../../../data/games/volt-white/encounters.json';
import stormSilverManifest from '../../../data/games/storm-silver/manifest.json';
import stormSilverSpecies from '../../../data/games/storm-silver/species.json';
import stormSilverMoves from '../../../data/games/storm-silver/moves.json';
import stormSilverEncounters from '../../../data/games/storm-silver/encounters.json';
import sacredGoldManifest from '../../../data/games/sacred-gold/manifest.json';
import sacredGoldSpecies from '../../../data/games/sacred-gold/species.json';
import sacredGoldMoves from '../../../data/games/sacred-gold/moves.json';
import sacredGoldEncounters from '../../../data/games/sacred-gold/encounters.json';
import radicalRedManifest from '../../../data/games/radical-red/manifest.json';
import radicalRedSpecies from '../../../data/games/radical-red/species.json';
import radicalRedMoves from '../../../data/games/radical-red/moves.json';
import radicalRedEncounters from '../../../data/games/radical-red/encounters.json';

// shortcut: each hack folder's files are imported by hand; switch to a glob if more hacks are added
const HACK_FILES: Record<string, { manifest: unknown; species?: SpeciesOverrides; moves?: MoveOverrides; encounters?: EncounterOverrides }> = {
  'renegade-platinum': {
    manifest: rpManifest, species: rpSpecies as SpeciesOverrides, moves: rpMoves as MoveOverrides, encounters: rpEncounters,
  },
  'run-and-bun': {
    manifest: runAndBunManifest, species: runAndBunSpecies as SpeciesOverrides, moves: runAndBunMoves as MoveOverrides, encounters: runAndBunEncounters,
  },
  'emerald-kaizo': {
    manifest: emeraldKaizoManifest, species: emeraldKaizoSpecies as SpeciesOverrides, moves: emeraldKaizoMoves as MoveOverrides, encounters: emeraldKaizoEncounters,
  },
  'inclement-emerald': {
    manifest: inclementEmeraldManifest, species: inclementEmeraldSpecies as SpeciesOverrides, moves: inclementEmeraldMoves as MoveOverrides, encounters: inclementEmeraldEncounters,
  },
  'rising-ruby': {
    manifest: risingRubyManifest, species: risingRubySpecies as SpeciesOverrides, moves: risingRubyMoves as MoveOverrides, encounters: risingRubyEncounters,
  },
  'sinking-sapphire': {
    manifest: sinkingSapphireManifest, species: sinkingSapphireSpecies as SpeciesOverrides, moves: sinkingSapphireMoves as MoveOverrides, encounters: sinkingSapphireEncounters,
  },
  'blaze-black': {
    manifest: blazeBlackManifest, species: blazeBlackSpecies as SpeciesOverrides, moves: blazeBlackMoves as MoveOverrides, encounters: blazeBlackEncounters,
  },
  'volt-white': {
    manifest: voltWhiteManifest, species: voltWhiteSpecies as SpeciesOverrides, moves: voltWhiteMoves as MoveOverrides, encounters: voltWhiteEncounters,
  },
  'storm-silver': {
    manifest: stormSilverManifest, species: stormSilverSpecies as SpeciesOverrides, moves: stormSilverMoves as MoveOverrides, encounters: stormSilverEncounters,
  },
  'sacred-gold': {
    manifest: sacredGoldManifest, species: sacredGoldSpecies as SpeciesOverrides, moves: sacredGoldMoves as MoveOverrides, encounters: sacredGoldEncounters,
  },
  'radical-red': {
    manifest: radicalRedManifest, species: radicalRedSpecies as SpeciesOverrides, moves: radicalRedMoves as MoveOverrides, encounters: radicalRedEncounters,
  },
};

// a made-up hack, only for tests: it never ships in data/games
const platinum: GameVersion = { key: 'platinum', name: 'Platinum', versionGroup: 'platinum', generation: 4, pokedexes: ['extended-sinnoh'] };
const versions = [platinum];
const manifest = {
  id: 'test-platinum', name: 'Test Platinum', base: 'platinum', hackVersion: '1.0', author: 'Tester',
  url: 'https://example.com/test-platinum', sources: ['https://example.com/docs'], verified: false,
  overrides: ['encounters', 'learnsets'], flags: { levelCapsEnforced: true },
};

const ids: Record<string, number> = { starly: 396, bidoof: 399, eevee: 133 };
const pokemonId = (species: string) => ids[species.toLowerCase()] ?? null;

describe('rom hack manifests', () => {
  it('accepts a complete manifest', () => {
    expect(validateManifest(manifest, 'test-platinum', versions).manifest?.name).toBe('Test Platinum');
  });

  it('rejects broken manifests with a reason', () => {
    const check = (patch: object, folder = 'test-platinum') => validateManifest({ ...manifest, ...patch }, folder, versions).error;
    expect(check({}, 'other-folder')).toContain("doesn't match its folder");
    expect(check({ base: 'not-a-game' })).toContain("doesn't exist");
    expect(check({ id: 'platinum' }, 'platinum')).toContain('clashes with an official game');
    expect(check({ url: 'http://example.com' })).toContain('https://');
    expect(check({ sources: [] })).toContain('at least one source');
    expect(check({ verified: 'yes' })).toContain('true or false');
    expect(check({ overrides: ['pokedex'] })).toContain('can only list');
    expect(check({ mechanicsGen: 12 })).toContain('mechanicsGen');
    expect(check({ devOnly: 'yes' })).toContain('devOnly');
    expect(check({ author: '' })).toContain('"author" is missing');
    expect(validateManifest(null, 'x', versions).error).toContain('not an object');
  });

  it('builds a picker entry from the base game', () => {
    const version = hackVersion(manifest as HackManifest, platinum);
    expect(version).toEqual(expect.objectContaining({ key: 'test-platinum', versionGroup: 'test-platinum', generation: 4, pokedexes: ['extended-sinnoh'] }));
    expect(version.hack).toEqual({ base: 'platinum', baseGroup: 'platinum', hackVersion: '1.0', author: 'Tester', url: 'https://example.com/test-platinum',
      sources: ['https://example.com/docs'],
    });
  });

  it('plays by its mechanics generation when it has one', () => {
    expect(hackVersion({ ...manifest, mechanicsGen: 6 } as HackManifest, platinum).generation).toBe(6);
  });

  it('puts rom hacks in their own group after the official games', () => {
    const groups = groupGames([hackVersion(manifest as HackManifest, platinum), platinum]);
    expect(groups.map((g) => g.label)).toEqual(['Generation 4', 'ROM hacks']);
  });
});

describe('rom hack overrides', () => {
  const row = (pokemon: number, area: string): Encounter => ({ pokemon, area, method: 'walk', minLevel: 2, maxLevel: 4, rate: 50 });

  it('replaces listed areas and keeps the rest', () => {
    const base = [row(396, 'Route 201'), row(399, 'Route 201'), row(399, 'Route 202')];
    const { data, problems } = applyEncounters(base, {
      areas: { 'route 201': [{ species: 'Eevee', method: 'walk', minLevel: 5, maxLevel: 5, rate: 100 }], 'Lake Verity': [] },
    }, pokemonId);
    expect(data).toEqual([row(399, 'Route 202'), { pokemon: 133, area: 'route 201', method: 'walk', minLevel: 5, maxLevel: 5, rate: 100 }]);
    expect(problems).toEqual([]);
  });

  it('drops every base area with replaceAll and keeps the file order as story order', () => {
    const { data } = applyEncounters([row(399, 'Route 202')], {
      replaceAll: true,
      areas: {
        'Route 201': [{ species: 'Starly', method: 'listed', minLevel: 0, maxLevel: 0, rate: 0 }],
        'Lake Verity': [{ species: 'Eevee', method: 'listed', minLevel: 0, maxLevel: 0, rate: 0 }],
      },
    }, pokemonId);
    expect(data.map((e) => `${e.order}:${e.area}:${e.pokemon}`)).toEqual(['0:Route 201:396', '1:Lake Verity:133']);
  });

  it('reports unknown species instead of adding them', () => {
    const { data, problems } = applyEncounters([], { areas: { 'Route 201': [{ species: 'Missingno', method: 'walk', minLevel: 1, maxLevel: 1, rate: 1 }] } }, pokemonId);
    expect(data).toEqual([]);
    expect(problems).toEqual(['encounters: "Missingno" in Route 201 isn\'t a known Pokémon']);
  });

  it('replaces a pokemon learnset, adding moves the base game lacks', () => {
    const base: GameLearnsetFile = { moves: ['Tackle', 'Growl'], machines: {}, pokemon: [[396, { L: [[0, 1]] }], [399, { L: [[1, 1]] }]] };
    const moveName = (n: string) => (['Tackle', 'Brave Bird'].find((m) => m.toLowerCase() === n.toLowerCase()) ?? null);
    const { data, problems } = applyLearnsets(base, { pokemon: { Starly: { level: [['Tackle', 1], ['brave bird', 40], ['Fake Move', 5]] } } }, pokemonId, moveName);
    expect(data.moves).toEqual(['Tackle', 'Growl', 'Brave Bird']);
    expect(new Map(data.pokemon).get(396)).toEqual({ L: [[0, 1], [2, 40]], M: [], T: [], E: [] });
    expect(new Map(data.pokemon).get(399)).toEqual({ L: [[1, 1]] }); // untouched
    expect(problems).toEqual(['learnsets: "Fake Move" for Starly isn\'t a known move']);
    expect(base.moves).toEqual(['Tackle', 'Growl']); // the base file isn't changed
  });
});

describe('rom hack species and move changes', () => {
  const known = (names: string[]) => (n: string) => names.includes(n);

  it('keeps good entries and reports bad ones', () => {
    const { data, problems } = buildPatch(
      { pokemon: {
        Altaria: { types: ['dragon', 'fairy'] },
        Absol: { stats: { atk: 130 } },
        Ampharos: { types: ['electric', 'shadow'] },
        Arbok: { stats: { atk: 999 } },
        Fakemon: { types: ['normal'] },
      } },
      { moves: { Cut: { type: 'grass', power: 60 }, 'Disarming Voice': { type: '50' }, Splash: { power: 400 } } },
      known(['Altaria', 'Absol', 'Ampharos', 'Arbok']), known(['Cut', 'Disarming Voice', 'Splash']),
    );
    expect([...data.species.keys()]).toEqual(['altaria', 'absol']);
    expect([...data.moves.keys()]).toEqual(['cut']);
    expect(problems).toEqual([
      'species: Ampharos has types ["electric","shadow"], which aren\'t one or two real types',
      'species: Arbok has bad stats atk=999',
      'species: "Fakemon" isn\'t a known Pokémon',
      'moves: Disarming Voice has type "50", which isn\'t a real type',
      'moves: Splash has a power or accuracy out of range',
    ]);
  });

  it('applies types, stats and abilities to the dex and leaves the rest alone', () => {
    const dex = [
      { showdown: 'Altaria', types: ['dragon', 'flying'], stats: { hp: 75, atk: 70, def: 90, spa: 70, spd: 105, spe: 80 }, abilities: [{ name: 'Natural Cure', hidden: false }] },
      { showdown: 'Swablu', types: ['normal', 'flying'], stats: { hp: 45, atk: 40, def: 60, spa: 40, spd: 75, spe: 50 }, abilities: [] },
    ] as unknown as DexPokemon[]; // only the fields applySpecies reads
    const patch = { species: new Map([['altaria', { types: ['dragon', 'fairy'], stats: { atk: 90 }, abilities: ['Natural Cure', 'Pixilate'] }]]), moves: new Map() };
    const [altaria, swablu] = applySpecies(dex, patch);
    expect(altaria.types).toEqual(['dragon', 'fairy']);
    expect(altaria.stats).toEqual({ hp: 75, atk: 90, def: 90, spa: 70, spd: 105, spe: 80 });
    expect(altaria.abilities).toEqual([{ name: 'Natural Cure', hidden: false }, { name: 'Pixilate', hidden: false }]);
    expect(swablu).toBe(dex[1]);
  });
});
// the real hack folders, checked the way the app loads them
describe('data/games rom hack files', () => {
  const official = (games.versions as GameVersion[]);
  const species = new Set(pokemon.flatMap((p) => (p.showdown ? [toID(p.showdown)] : [])));
  const showdownId = new Map(pokemon.flatMap((p) => (p.showdown ? [[toID(p.showdown), p.id] as const] : [])));

  for (const folder of hacks.hacks) {
    const files = HACK_FILES[folder];

    it(`${folder} has a valid manifest`, () => {
      expect(validateManifest(files.manifest, folder, official).error).toBeUndefined();
    });

    it(`${folder} species and move changes all apply`, () => {
      const { problems } = buildPatch(files.species ?? null, files.moves ?? null, (n) => species.has(toID(n)), (n) => Dex.moves.get(n).exists);
      expect(problems).toEqual([]);
    });

    it(`${folder} encounters use real species`, () => {
      const { problems } = applyEncounters([], files.encounters ?? { areas: {} }, (n) => showdownId.get(toID(n)) ?? null);
      expect(problems).toEqual([]);
    });
  }
});
