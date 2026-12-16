import { describeEvolution, EvolutionContext, EvolutionRow, nextEvolutions } from './evolutions';

const ORDER = ['red-blue', 'gold-silver', 'diamond-pearl', 'black-white', 'x-y', 'sun-moon', 'sword-shield'];
const NAMES: Record<number, string> = { 223: 'Remoraid', 588: 'Karrablast', 26: 'Raichu', 53: 'Persian', 863: 'Perrserker' };
const ctx = (gameGroup: string, regions: string[] = []): EvolutionContext => ({
  groupOrder: (g) => ORDER.indexOf(g),
  gameGroup,
  gameRegions: new Set(regions),
  isForm: (key) => ['pikachu', 'raichu-alola', 'meowth-alola', 'meowth-galar', 'persian-alola'].includes(key),
  speciesName: (id) => NAMES[id] ?? `#${id}`,
});
const row = (r: Partial<EvolutionRow> & Pick<EvolutionRow, 'species' | 'from' | 'trigger' | 'versionGroup'>): EvolutionRow => ({ chain: 1, ...r });

describe('describeEvolution', () => {
  const name = (id: number) => NAMES[id] ?? `#${id}`;

  it('writes each kind of method as plain english', () => {
    expect(describeEvolution(row({ species: 3, from: 2, trigger: 'level-up', versionGroup: 'red-blue', minimumLevel: 32 }), name)).toBe('Level 32');
    expect(describeEvolution(row({ species: 26, from: 25, trigger: 'use-item', versionGroup: 'red-blue', triggerItem: 'Thunder Stone' }), name))
      .toBe('Use a Thunder Stone');
    expect(describeEvolution(row({ species: 196, from: 133, trigger: 'level-up', versionGroup: 'gold-silver', minimumHappiness: 160, timeOfDay: 'day' }), name))
      .toBe('Level up with high friendship during the day');
    expect(describeEvolution(row({ species: 208, from: 95, trigger: 'trade', versionGroup: 'gold-silver', heldItem: 'Metal Coat' }), name))
      .toBe('Trade holding a Metal Coat');
    expect(describeEvolution(row({ species: 589, from: 588, trigger: 'trade', versionGroup: 'black-white', tradeSpeciesId: 588 }), name))
      .toBe('Trade for Karrablast');
    expect(describeEvolution(row({ species: 226, from: 458, trigger: 'level-up', versionGroup: 'diamond-pearl', partySpeciesId: 223 }), name))
      .toBe('Level up with Remoraid in the party');
    expect(describeEvolution(row({ species: 462, from: 82, trigger: 'level-up', versionGroup: 'diamond-pearl', location: 'Mt. Coronet' }), name))
      .toBe('Level up at Mt. Coronet');
  });
});

describe('nextEvolutions', () => {
  const magnezone = [
    row({ species: 462, from: 82, trigger: 'level-up', versionGroup: 'diamond-pearl', location: 'Mt. Coronet' }),
    row({ species: 462, from: 82, trigger: 'level-up', versionGroup: 'x-y', location: 'Route 13' }),
    row({ species: 462, from: 82, trigger: 'use-item', versionGroup: 'sword-shield', triggerItem: 'Thunder Stone' }),
  ];

  it("uses each target's newest method at or before the game", () => {
    expect(nextEvolutions(magnezone, 82, 'magneton', true, ctx('x-y'))[0].how).toEqual(['Level up at Route 13']);
    expect(nextEvolutions(magnezone, 82, 'magneton', true, ctx('sword-shield'))[0].how).toEqual(['Use a Thunder Stone']);
    expect(nextEvolutions(magnezone, 82, 'magneton', true, ctx('gold-silver'))).toEqual([]); // not in the game yet
  });

  const raichu = [
    row({ species: 26, from: 25, trigger: 'use-item', versionGroup: 'red-blue', triggerItem: 'Thunder Stone', requiredPokemonForm: 'pikachu' }),
    row({ species: 26, from: 25, trigger: 'use-item', versionGroup: 'sun-moon', triggerItem: 'Thunder Stone', requiredPokemonForm: 'pikachu',
      region: 'alola', evolvedPokemonForm: 'raichu-alola' }),
  ];

  it('keeps regional evolutions to their region, where they replace the usual one', () => {
    expect(nextEvolutions(raichu, 25, 'pikachu', true, ctx('sun-moon', ['alola'])).map((e) => e.target)).toEqual([{ species: 26, form: 'raichu-alola' }]);
    expect(nextEvolutions(raichu, 25, 'pikachu', true, ctx('sword-shield', ['galar'])).map((e) => e.target)).toEqual([{ species: 26, form: null }]);
  });

  const meowth = [
    row({ species: 53, from: 52, trigger: 'level-up', versionGroup: 'red-blue', minimumLevel: 28 }),
    row({ species: 53, from: 52, trigger: 'level-up', versionGroup: 'sun-moon', minimumHappiness: 160, requiredPokemonForm: 'meowth-alola',
      evolvedPokemonForm: 'persian-alola' }),
    row({ species: 863, from: 52, trigger: 'level-up', versionGroup: 'sword-shield', minimumLevel: 28, requiredPokemonForm: 'meowth-galar' }),
  ];

  it('gives a regional form only its own evolutions', () => {
    expect(nextEvolutions(meowth, 52, 'meowth-galar', false, ctx('sword-shield', ['galar']))).toEqual([{ target: { species: 863, form: null }, how: ['Level 28'] }]);
    expect(nextEvolutions(meowth, 52, 'meowth', true, ctx('sword-shield', ['galar'])).map((e) => e.target.species)).toEqual([53]);
  });

  it('collapses cosmetic forms into one line', () => {
    const vivillon = ['vivillon-polar', 'vivillon-tundra'].map((form) =>
      row({ species: 666, from: 665, trigger: 'level-up', versionGroup: 'x-y', minimumLevel: 12, requiredPokemonForm: `spewpa-${form.slice(9)}`, evolvedPokemonForm: form }));
    expect(nextEvolutions(vivillon, 665, 'spewpa', true, ctx('x-y'))).toEqual([{ target: { species: 666, form: null }, how: ['Level 12'] }]);
  });
});
