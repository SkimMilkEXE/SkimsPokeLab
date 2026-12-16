import { toID } from './names';

// role checklist (plan 6.2 C): which jobs the team covers, from moves, abilities and items. ids are showdown ids

export interface RoleRule {
  role: string;
  hint: string; // what counts, shown when nobody covers it
  moves?: string[];
  abilities?: string[];
  items?: string[];
  priority?: boolean; // any damaging priority move counts
}

export const SINGLES_ROLES: RoleRule[] = [
  { role: 'Hazard setter', hint: 'Stealth Rock, Spikes, Toxic Spikes, Sticky Web', moves: ['stealthrock', 'spikes', 'toxicspikes', 'stickyweb', 'stoneaxe', 'ceaselessedge'] },
  { role: 'Hazard removal', hint: 'Rapid Spin, Defog, Mortal Spin, Tidy Up, Court Change', moves: ['rapidspin', 'defog', 'mortalspin', 'tidyup', 'courtchange'] },
  { role: 'Pivot', hint: 'U-turn, Volt Switch, Flip Turn, Parting Shot, Teleport', moves: ['uturn', 'voltswitch', 'flipturn', 'partingshot', 'teleport', 'chillyreception', 'shedtail'] },
  {
    role: 'Speed control', hint: 'Choice Scarf, priority moves, Tailwind, Trick Room, Thunder Wave, Icy Wind',
    moves: ['tailwind', 'trickroom', 'thunderwave', 'icywind', 'electroweb', 'stickyweb'], items: ['choicescarf'], priority: true,
  },
  {
    role: 'Status absorber or cleric', hint: 'Heal Bell, Aromatherapy, Natural Cure, Guts, Lum Berry',
    moves: ['healbell', 'aromatherapy'], abilities: ['naturalcure', 'guts', 'purifyingsalt', 'comatose'], items: ['lumberry'],
  },
  {
    role: 'Setup sweeper', hint: 'Swords Dance, Dragon Dance, Nasty Plot, Quiver Dance...',
    moves: ['swordsdance', 'dragondance', 'nastyplot', 'quiverdance', 'calmmind', 'bulkup', 'shellsmash', 'shiftgear', 'bellydrum', 'coil',
      'victorydance', 'agility', 'rockpolish', 'geomancy', 'tailglow', 'clangoroussoul', 'filletaway', 'noretreat', 'curse'],
  },
];

// vgc and other doubles formats play around different jobs
export const DOUBLES_ROLES: RoleRule[] = [
  { role: 'Fake Out', hint: 'Fake Out', moves: ['fakeout'] },
  { role: 'Protect', hint: 'Protect, Detect, Spiky Shield, King\'s Shield...', moves: ['protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark', 'obstruct'] },
  { role: 'Redirection', hint: 'Follow Me, Rage Powder', moves: ['followme', 'ragepowder', 'spotlight'] },
  { role: 'Speed control', hint: 'Tailwind, Trick Room, Icy Wind, Electroweb, Thunder Wave, Choice Scarf', moves: ['tailwind', 'trickroom', 'icywind', 'electroweb', 'thunderwave', 'bleakwindstorm', 'scaryface'], items: ['choicescarf'] },
];

export interface RoleMember {
  name: string;
  moves: string[];
  ability: string | null;
  item: string | null;
}

export interface RoleResult {
  role: string;
  hint: string;
  by: { name: string; reason: string }[]; // empty = missing
}

// `priority` holds the ids of damaging moves with priority above 0
export function roleChecklist(members: RoleMember[], rules: RoleRule[], priority = new Set<string>()): RoleResult[] {
  return rules.map((rule) => ({
    role: rule.role,
    hint: rule.hint,
    by: members.flatMap((m) => {
      const reasons = [
        ...m.moves.filter((move) => rule.moves?.includes(toID(move)) || (rule.priority && priority.has(toID(move)))),
        ...(m.ability && rule.abilities?.includes(toID(m.ability)) ? [m.ability] : []),
        ...(m.item && rule.items?.includes(toID(m.item)) ? [m.item] : []),
      ];
      return reasons.length ? [{ name: m.name, reason: reasons.join(', ') }] : [];
    }),
  }));
}
