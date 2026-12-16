import { DexList, DexPokemon, filterDex, inGame, sortDex, tierField } from './dex';
import { toID } from './names';

const mon = (over: Partial<DexPokemon>): DexPokemon => ({
  id: 1, key: 'x', name: 'X', form: null, speciesId: 1, generation: 1, types: ['normal'],
  stats: { hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 }, abilities: [], isDefault: true,
  isMega: false, isGmax: false, region: null, battleOnly: false, legendary: false, mythical: false,
  showdown: 'X', sprite: null, ...over,
});

const pikachu = mon({ id: 25, key: 'pikachu', name: 'Pikachu', speciesId: 25, types: ['electric'], showdown: 'Pikachu', stats: { hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 } });
const raichu = mon({ id: 26, key: 'raichu', name: 'Raichu', speciesId: 26, types: ['electric'], showdown: 'Raichu', stats: { hp: 60, atk: 90, def: 55, spa: 90, spd: 80, spe: 110 } });
const alolan = mon({ id: 10100, key: 'raichu-alola', name: 'Alolan Raichu', speciesId: 26, types: ['electric', 'psychic'], isDefault: false, region: 'alola', showdown: 'Raichu-Alola', generation: 1 });
const mega = mon({ id: 10034, key: 'charizard-mega-x', name: 'Mega Charizard X', speciesId: 6, types: ['fire', 'dragon'], isDefault: false, isMega: true, showdown: 'Charizard-Mega-X' });
const all = [raichu, mega, alolan, pikachu];
const none = { query: '', type: '', generation: null, forms: 'all' as const };

describe('filterDex', () => {
  it('searches by number, english name and showdown name', () => {
    expect(filterDex(all, { ...none, query: '26' }).map((p) => p.key)).toEqual(['raichu', 'raichu-alola']);
    expect(filterDex(all, { ...none, query: '#25' }).map((p) => p.key)).toEqual(['pikachu']);
    expect(filterDex(all, { ...none, query: 'alolan' }).map((p) => p.key)).toEqual(['raichu-alola']);
    expect(filterDex(all, { ...none, query: 'mega-x' }).map((p) => p.key)).toEqual(['charizard-mega-x']);
  });

  it('filters by type and form kind', () => {
    expect(filterDex(all, { ...none, type: 'psychic' }).map((p) => p.key)).toEqual(['raichu-alola']);
    expect(filterDex(all, { ...none, forms: 'base' }).length).toBe(2);
    expect(filterDex(all, { ...none, forms: 'mega' }).map((p) => p.key)).toEqual(['charizard-mega-x']);
    expect(filterDex(all, { ...none, forms: 'regional' }).map((p) => p.key)).toEqual(['raichu-alola']);
  });
});

describe('sortDex', () => {
  it('sorts by number, then form id, without changing the input', () => {
    expect(sortDex(all, 'number').map((p) => p.key)).toEqual(['charizard-mega-x', 'pikachu', 'raichu', 'raichu-alola']);
    expect(all[0].key).toBe('raichu');
  });

  it('puts the highest speed and total first', () => {
    expect(sortDex([pikachu, raichu], 'speed')[0].key).toBe('raichu');
    expect(sortDex([pikachu, raichu], 'bst')[0].key).toBe('raichu');
  });
});

describe('inGame', () => {
  const dexes: DexList[] = [
    { key: 'kanto', name: 'Kanto', region: 'kanto', versionGroups: [], species: [25, 26] },
    { key: 'original-alola', name: 'Alola', region: 'alola', versionGroups: [], species: [25, 26] },
  ];

  it('allows base forms of the dex species and only that region\'s regional forms', () => {
    const kanto = inGame(dexes, ['kanto']);
    expect([pikachu, raichu, alolan, mega].filter(kanto).map((p) => p.key)).toEqual(['pikachu', 'raichu']);
    expect(inGame(dexes, ['original-alola'])(alolan)).toBe(true);
  });
});

describe('toID', () => {
  it('follows showdown ids', () => {
    expect(toID('Farfetch’d')).toBe('farfetchd');
    expect(toID('Indeedee-F')).toBe('indeedeef');
    expect(toID('Type: Null')).toBe('typenull');
  });
});

describe('tierField', () => {
  it('picks the tier list that fits the format', () => {
    expect(tierField('gen9ou', false)).toBe('tier');
    expect(tierField('gen9nationaldex', false)).toBe('natDexTier');
    expect(tierField('gen9doublesou', true)).toBe('doublesTier');
    expect(tierField('gen9nationaldexdoublesubers', true)).toBe('doublesTier');
    expect(tierField('gen9vgc2025regi', true)).toBeNull();
    expect(tierField('gen9bssregi', false)).toBeNull();
  });
});
