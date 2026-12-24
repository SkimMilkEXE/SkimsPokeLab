import { Encounter } from './encounters';
import { GameLearnsetFile } from './learnsets';
import { applyEncounters, applyLearnsets, hackVersion, HackManifest, validateManifest } from './rom-hacks';
import { GameVersion, groupGames } from './team-list';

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
    expect(check({ overrides: ['species'] })).toContain('can only list');
    expect(check({ author: '' })).toContain('"author" is missing');
    expect(validateManifest(null, 'x', versions).error).toContain('not an object');
  });

  it('builds a picker entry from the base game', () => {
    const version = hackVersion(manifest as HackManifest, platinum);
    expect(version).toEqual(expect.objectContaining({ key: 'test-platinum', versionGroup: 'test-platinum', generation: 4, pokedexes: ['extended-sinnoh'] }));
    expect(version.hack).toEqual({ base: 'platinum', baseGroup: 'platinum', hackVersion: '1.0', author: 'Tester', url: 'https://example.com/test-platinum' });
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
