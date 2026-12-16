import { Evolution } from './encounters';

// evolution info for a playthrough (plan 4.2): what a pokemon evolves into in one game, and how

// one row of assets/data/evolutions.json. pokeapi's columns, camelCased, with ids swapped for names
export interface EvolutionRow extends Evolution {
  trigger: string;
  versionGroup: string; // the game this method is from; it holds until a newer game changes it
  minimumLevel?: number;
  minimumHappiness?: number;
  minimumAffection?: number;
  minimumBeauty?: number;
  triggerItem?: string;
  heldItem?: string;
  knownMove?: string;
  knownMoveType?: string;
  usedMove?: string;
  minimumMoveCount?: number;
  minimumDamageTaken?: number;
  minimumSteps?: number;
  timeOfDay?: string;
  location?: string;
  gender?: string;
  partySpeciesId?: number;
  partyType?: string;
  tradeSpeciesId?: number;
  relativePhysicalStats?: number;
  needsOverworldRain?: boolean;
  turnUpsideDown?: boolean;
  needsMultiplayer?: boolean;
  nearSpecialRock?: boolean;
  region?: string;
  requiredPokemonForm?: string;
  evolvedPokemonForm?: string;
  conditionExpression?: string;
  natureBitmask?: number;
}

export interface EvolutionContext {
  groupOrder: (versionGroup: string) => number; // release order; -1 for unknown
  gameGroup: string;
  gameRegions: Set<string>; // regions of the game's pokedexes
  isForm: (key: string) => boolean; // a battle-distinct form in pokemon.json (not cosmetic like burmy-sandy)
  speciesName: (id: number) => string;
}

export interface NextEvolution {
  target: { species: number; form: string | null }; // form: a pokemon.json key, e.g. raichu-alola
  how: string[]; // one line per way it can evolve
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const TIMES: Record<string, string> = { day: 'during the day', night: 'at night', dusk: 'at dusk', 'full-moon': 'under a full moon' };
const AN = (word: string) => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`);

// one way of evolving as plain english: "Level 36", "Use a Thunder Stone", "Trade holding a Metal Coat"
export function describeEvolution(row: EvolutionRow, speciesName: (id: number) => string): string {
  const extras: string[] = [];
  if (row.heldItem && row.trigger !== 'trade') extras.push(`holding ${AN(row.heldItem)}`);
  if (row.minimumHappiness) extras.push('with high friendship');
  if (row.minimumAffection) extras.push('with high affection');
  if (row.minimumBeauty) extras.push('with high Beauty');
  if (row.knownMove) extras.push(`knowing ${row.knownMove}`);
  if (row.knownMoveType) extras.push(`knowing ${AN(cap(row.knownMoveType))}-type move`);
  if (row.partySpeciesId) extras.push(`with ${speciesName(row.partySpeciesId)} in the party`);
  if (row.partyType) extras.push(`with ${AN(cap(row.partyType))}-type in the party`);
  if (row.relativePhysicalStats === 1) extras.push('if Attack is higher than Defense');
  if (row.relativePhysicalStats === -1) extras.push('if Defense is higher than Attack');
  if (row.relativePhysicalStats === 0) extras.push('if Attack and Defense are equal');
  if (row.timeOfDay) extras.push(TIMES[row.timeOfDay] ?? `(${row.timeOfDay})`);
  if (row.location) extras.push(`at ${row.location}`);
  if (row.needsOverworldRain) extras.push('while it rains');
  if (row.turnUpsideDown) extras.push('with the console held upside down');
  if (row.nearSpecialRock) extras.push('near a special rock');
  if (row.minimumSteps) extras.push(`after walking ${row.minimumSteps} steps with it following you`);
  if (row.needsMultiplayer) extras.push('in a link play session');
  if (row.gender) extras.push(`(${row.gender} only)`);
  if (row.region) extras.push(`(in ${cap(row.region)})`);
  if (row.conditionExpression || row.natureBitmask) extras.push('(depends on its personality or nature)');

  let base: string;
  switch (row.trigger) {
    case 'level-up':
      base = row.minimumLevel ? `Level ${row.minimumLevel}` : 'Level up';
      break;
    case 'use-item':
      base = `Use ${AN(row.triggerItem ?? 'item')}`;
      break;
    case 'trade':
      base = ['Trade', row.heldItem ? `holding ${AN(row.heldItem)}` : '', row.tradeSpeciesId ? `for ${speciesName(row.tradeSpeciesId)}` : '']
        .filter(Boolean).join(' ');
      break;
    case 'shed':
      base = 'Appears when Nincada evolves, with an empty party slot and a spare Poké Ball';
      break;
    case 'spin':
      base = 'Spin the character around while it holds a Sweet';
      break;
    case 'tower-of-darkness':
      base = 'Complete the Tower of Darkness';
      break;
    case 'tower-of-waters':
      base = 'Complete the Tower of Waters';
      break;
    case 'three-critical-hits':
      base = 'Land three critical hits in one battle';
      break;
    case 'take-damage':
      base = `Take at least ${row.minimumDamageTaken ?? 49} damage, then walk under the stone arch in the Dusty Bowl`;
      break;
    case 'recoil-damage':
      base = `Lose at least ${row.minimumDamageTaken ?? 294} HP from recoil, then level up`;
      break;
    case 'agile-style-move':
    case 'strong-style-move':
    case 'use-move':
      base = `Use ${row.usedMove ?? 'its signature move'} ${row.minimumMoveCount ?? 20} times` +
        (row.trigger === 'use-move' ? '' : ` in ${row.trigger === 'agile-style-move' ? 'Agile' : 'Strong'} Style`) + ', then level up';
      break;
    case 'three-defeated-bisharp':
      base = "Defeat three Bisharp that hold a Leader's Crest, then level up";
      break;
    case 'gimmighoul-coins':
      base = 'Level up with 999 Gimmighoul Coins';
      break;
    case 'in-battle-level-up':
      base = row.minimumLevel ? `Level ${row.minimumLevel} during a battle` : 'Level up during a battle';
      break;
    default:
      base = cap(row.trigger.replaceAll('-', ' '));
  }
  return [base, ...extras].join(' ');
}

// what `species` (as `formKey`, its pokemon.json key) evolves into in one game. a method counts from the game
// it was added in until a newer game replaces it, so each target uses its newest rows at or before this game
export function nextEvolutions(rows: EvolutionRow[], species: number, formKey: string, isDefaultForm: boolean, ctx: EvolutionContext): NextEvolution[] {
  const gameOrder = ctx.groupOrder(ctx.gameGroup);
  const candidates = rows.filter((r) => {
    if (r.from !== species) return false;
    const order = ctx.groupOrder(r.versionGroup);
    if (order < 0 || order > gameOrder) return false;
    if (r.region && !ctx.gameRegions.has(r.region)) return false;
    // a regional form only follows rows made for it; cosmetic forms (burmy-sandy) follow the species' rows
    if (r.requiredPokemonForm && ctx.isForm(r.requiredPokemonForm)) return r.requiredPokemonForm === formKey;
    return isDefaultForm || (!!r.requiredPokemonForm && !ctx.isForm(r.requiredPokemonForm));
  });

  // inside its region a regional evolution replaces the usual one (pikachu only becomes alolan raichu in alola)
  const regional = new Set(candidates.filter((r) => r.region).map((r) => r.species));
  const byTarget = new Map<string, EvolutionRow[]>();
  for (const r of candidates.filter((c) => c.region || !regional.has(c.species))) {
    const form = r.evolvedPokemonForm && ctx.isForm(r.evolvedPokemonForm) ? r.evolvedPokemonForm : null;
    const key = `${r.species}|${form ?? ''}`;
    byTarget.set(key, [...(byTarget.get(key) ?? []), r]);
  }

  return [...byTarget].map(([key, list]) => {
    const newest = Math.max(...list.map((r) => ctx.groupOrder(r.versionGroup)));
    const how = [...new Set(list.filter((r) => ctx.groupOrder(r.versionGroup) === newest).map((r) => describeEvolution(r, ctx.speciesName)))];
    const [species, form] = key.split('|');
    return { target: { species: Number(species), form: form || null }, how };
  });
}
