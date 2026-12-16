import { toID } from './names';

// which held items the editor offers a pokemon

// items with no use in battle: evolution items, fossils, sweets, valuables. poke balls and TRs are caught by rule
const NO_BATTLE_USE = new Set([
  'armorfossil', 'clawfossil', 'coverfossil', 'domefossil', 'helixfossil', 'jawfossil', 'plumefossil', 'rootfossil',
  'sailfossil', 'skullfossil', 'oldamber', 'fossilizedbird', 'fossilizeddino', 'fossilizeddrake', 'fossilizedfish',
  'dawnstone', 'duskstone', 'firestone', 'icestone', 'leafstone', 'moonstone', 'shinystone', 'sunstone', 'thunderstone',
  'waterstone', 'ovalstone', 'dragonscale', 'dubiousdisc', 'electirizer', 'magmarizer', 'protector', 'reapercloth',
  'upgrade', 'prismscale', 'sachet', 'whippeddream',
  'auspiciousarmor', 'maliciousarmor', 'chippedpot', 'crackedpot', 'masterpieceteacup', 'unremarkableteacup',
  'galaricacuff', 'galaricawreath', 'metalalloy', 'sweetapple', 'tartapple', 'syrupyapple',
  'berrysweet', 'cloversweet', 'flowersweet', 'lovesweet', 'ribbonsweet', 'starsweet', 'strawberrysweet',
  'bignugget', 'bottlecap', 'goldbottlecap', 'prettyfeather', 'rarebone',
]);

// the go-to competitive items, shown first when there are no usage stats to rank by. missing ones are skipped per generation
export const POPULAR_ITEMS = [
  'Air Balloon', 'Assault Vest', 'Booster Energy', 'Choice Band', 'Choice Scarf', 'Choice Specs', 'Covert Cloak',
  'Eviolite', 'Expert Belt', 'Focus Sash', 'Heavy-Duty Boots', 'Leftovers', 'Life Orb', 'Light Clay', 'Loaded Dice',
  'Lum Berry', 'Mental Herb', 'Power Herb', 'Rocky Helmet', 'Safety Goggles', 'Salac Berry', 'Sitrus Berry', 'Weakness Policy',
];

export interface ItemFacts {
  id: string;
  name: string;
  isPokeball?: boolean;
  itemUser?: string[]; // the only pokemon it works for (Light Ball, mega stones, Rusted Sword)
}

export interface SpeciesFacts {
  name: string;
  baseSpecies: string;
  requiredItems?: string[]; // a form that only exists holding one of these (Charizard-Mega-Y)
}

// false for items with no battle use, items made for a different pokemon, and anything but its own item for a form that needs one
export function itemFits(item: ItemFacts, species: SpeciesFacts): boolean {
  if (item.isPokeball || NO_BATTLE_USE.has(item.id) || /^tr\d+$/.test(item.id)) return false;
  if (species.requiredItems?.length) return species.requiredItems.includes(item.name); // the form can't hold anything else
  return !item.itemUser || item.itemUser.includes(species.name) || item.itemUser.includes(species.baseSpecies);
}

export interface PickerItem {
  name: string;
  desc: string;
  forSpecies: boolean;
}

export interface ItemSection<T extends PickerItem> {
  title: string;
  items: { item: T; pct: number | null }[];
}

// the item picker's sections: made for this pokemon, common in usage stats (by %), popular, then everything else.
// `usage` maps item id to its share of this pokemon's teams; each item shows once, in its first section
export function itemSections<T extends PickerItem>(items: T[], usage: Map<string, number>, query: string, species: string): ItemSection<T>[] {
  const q = query.trim().toLowerCase();
  const left = items.filter((i) => !q || i.name.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q));
  const take = (test: (i: T) => boolean) => {
    const out = left.filter(test);
    for (const i of out) left.splice(left.indexOf(i), 1);
    return out;
  };
  const pct = (i: T) => usage.get(toID(i.name)) ?? null;
  const sections: ItemSection<T>[] = [
    { title: `For ${species}`, items: take((i) => i.forSpecies).map((item) => ({ item, pct: pct(item) })) },
    {
      title: `Common on ${species}`,
      items: take((i) => usage.has(toID(i.name))).map((item) => ({ item, pct: pct(item) })).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)),
    },
    { title: 'Popular items', items: take((i) => POPULAR_ITEMS.includes(i.name)).map((item) => ({ item, pct: null })) },
    { title: 'All items', items: left.map((item) => ({ item, pct: null })) },
  ];
  return sections.filter((s) => s.items.length);
}
