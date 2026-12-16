import { itemFits, itemSections } from './items';

const item = (name: string, extra: { isPokeball?: boolean; itemUser?: string[] } = {}) =>
  ({ id: name.toLowerCase().replace(/[^a-z0-9]/g, ''), name, ...extra });
const charizard = { name: 'Charizard', baseSpecies: 'Charizard' };
const megaY = { name: 'Charizard-Mega-Y', baseSpecies: 'Charizard', requiredItems: ['Charizardite Y'] };

describe('itemFits', () => {
  it('drops items with no battle use', () => {
    expect(itemFits(item('Quick Ball', { isPokeball: true }), charizard)).toBe(false);
    expect(itemFits(item('Rare Bone'), charizard)).toBe(false);
    expect(itemFits(item('Fire Stone'), charizard)).toBe(false);
    expect(itemFits(item('TR01'), charizard)).toBe(false);
    expect(itemFits(item('Heavy-Duty Boots'), charizard)).toBe(true);
    expect(itemFits(item('Heat Rock'), charizard)).toBe(true);
  });

  it('only offers pokemon-specific items to their pokemon', () => {
    expect(itemFits(item('Light Ball', { itemUser: ['Pikachu'] }), charizard)).toBe(false);
    expect(itemFits(item('Charizardite X', { itemUser: ['Charizard'] }), charizard)).toBe(true);
    expect(itemFits(item('Charizardite X', { itemUser: ['Charizard'] }), megaY)).toBe(false);
    expect(itemFits(item('Charizardite Y', { itemUser: ['Charizard'] }), megaY)).toBe(true);
    expect(itemFits(item('Leftovers'), megaY)).toBe(false);
  });
});

describe('itemSections', () => {
  const items = ['Leftovers', 'Life Orb', 'Heavy-Duty Boots', 'Charizardite Y', 'Absorb Bulb', 'Booster Energy']
    .map((name) => ({ name, desc: name === 'Leftovers' ? 'Heals 1/16 each turn.' : '', forSpecies: name === 'Charizardite Y' }));

  it('groups: for the pokemon, common by usage, popular, then the rest', () => {
    const usage = new Map([['heavydutyboots', 60], ['lifeorb', 25]]);
    const sections = itemSections(items, usage, '', 'Charizard');
    expect(sections.map((s) => s.title)).toEqual(['For Charizard', 'Common on Charizard', 'Popular items', 'All items']);
    expect(sections[1].items.map((i) => [i.item.name, i.pct])).toEqual([['Heavy-Duty Boots', 60], ['Life Orb', 25]]);
    expect(sections[2].items.map((i) => i.item.name)).toEqual(['Leftovers', 'Booster Energy']);
    expect(sections[3].items.map((i) => i.item.name)).toEqual(['Absorb Bulb']);
  });

  it('searches names and effects, and drops empty sections', () => {
    const sections = itemSections(items, new Map(), 'heals', 'Charizard');
    expect(sections.map((s) => [s.title, s.items.length])).toEqual([['Popular items', 1]]);
  });
});
