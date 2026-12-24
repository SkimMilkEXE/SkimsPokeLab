import { TestBed } from '@angular/core/testing';
import { GameDataService } from './game-data.service';

// fake bundled files, keyed by the path after assets/data/. the hack is made up and only exists here
const FILES: Record<string, unknown> = {
  'games.json': { versions: [{ key: 'platinum', name: 'Platinum', versionGroup: 'platinum', generation: 4, pokedexes: ['extended-sinnoh'] }] },
  '../games/hacks.json': { hacks: ['test-platinum', 'broken-hack'] },
  '../games/test-platinum/manifest.json': {
    id: 'test-platinum', name: 'Test Platinum', base: 'platinum', hackVersion: '1.0', author: 'Tester',
    url: 'https://example.com', sources: ['https://example.com/docs'], verified: false, overrides: ['encounters'], flags: {},
  },
  '../games/test-platinum/encounters.json': { areas: { 'Route 201': [{ species: 'Eevee', method: 'walk', minLevel: 5, maxLevel: 5, rate: 100 }] } },
  '../games/broken-hack/manifest.json': { id: 'broken-hack' },
  'pokemon.json': [{ id: 133, showdown: 'Eevee' }, { id: 399, showdown: 'Bidoof' }],
  'encounters/platinum.json': [
    { pokemon: 399, area: 'Route 201', method: 'walk', minLevel: 2, maxLevel: 3, rate: 50 },
    { pokemon: 399, area: 'Route 202', method: 'walk', minLevel: 3, maxLevel: 4, rate: 50 },
  ],
  '../games/platinum/bosses.json': { game: 'platinum', bosses: [] },
};

describe('GameDataService rom hacks', () => {
  let service: GameDataService;

  beforeEach(() => {
    vi.stubGlobal('fetch', (url: string) => {
      const file = url.replace(/^assets\/data\//, '');
      const body = FILES[file];
      return Promise.resolve({ ok: body !== undefined, status: body === undefined ? 404 : 200, json: () => Promise.resolve(body) });
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    service = TestBed.inject(GameDataService);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('lists valid hacks after the official games and skips broken ones', async () => {
    const versions = await service.getVersions();
    expect(versions.map((v) => v.key)).toEqual(['platinum', 'test-platinum']);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('broken-hack'));
  });

  it("serves a hack's encounters as the base game's with its areas replaced", async () => {
    const rows = await service.getEncounters('test-platinum');
    expect(rows.map((r) => `${r.area}:${r.pokemon}`)).toEqual(['Route 202:399', 'Route 201:133']);
    expect((await service.getEncounters('platinum')).length).toBe(2); // the base game is unchanged
  });

  it("never gives a hack the base game's bosses", async () => {
    expect(await service.getBosses('test-platinum')).toBeNull();
    expect(await service.getBosses('platinum')).not.toBeNull();
  });
});
