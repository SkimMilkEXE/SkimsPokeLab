import { Dex, Teams } from '@pkmn/sim';
import { exportMember, exportTeam, NameLookup, parseShowdown, toMembers } from './showdown-text';

// checks names against showdown's own gen 9 dex, the way the app does
const dex = Dex.forGen(9);
const lookup: NameLookup = {
  species: (n) => (dex.species.get(n).exists ? dex.species.get(n).name : null),
  ability: (n) => (dex.abilities.get(n).exists ? dex.abilities.get(n).name : null),
  item: (n) => (dex.items.get(n).exists ? dex.items.get(n).name : null),
  move: (n) => (dex.moves.get(n).exists ? dex.moves.get(n).name : null),
};

const TEAM = `Chompy (Garchomp) @ Choice Scarf
Ability: Rough Skin
Tera Type: Fire
EVs: 4 HP / 252 Atk / 252 Spe
Jolly Nature
- Earthquake
- Dragon Claw
- Stone Edge
- Fire Fang

Rotom-Wash @ Leftovers
Ability: Levitate
Level: 50
EVs: 252 HP / 4 SpA / 252 SpD
Calm Nature
IVs: 0 Atk
- Hydro Pump
- Volt Switch
- Will-O-Wisp
- Protect

Ferrothorn
Ability: Iron Barbs
- Hidden Power [Fire]
`;

// showdown ends every line with two spaces; compare without them
const clean = (text: string) => text.replace(/ +\n/g, '\n').trim();

describe('showdown text', () => {
  it('reads every field of a set', () => {
    const [chomp, rotom] = parseShowdown(TEAM);
    expect(chomp).toEqual({
      species: 'Garchomp', nickname: 'Chompy', item: 'Choice Scarf', ability: 'Rough Skin', level: null,
      teraType: 'Fire', nature: 'Jolly', evs: { hp: 4, atk: 252, spe: 252 }, ivs: {},
      moves: ['Earthquake', 'Dragon Claw', 'Stone Edge', 'Fire Fang'], shiny: false, unknown: [], notKept: [],
    });
    expect(rotom.species).toBe('Rotom-Wash');
    expect(rotom.level).toBe(50);
    expect(rotom.ivs).toEqual({ atk: 0 });
  });

  it('reads the same sets as showdown does', () => {
    const ours = parseShowdown(TEAM);
    const theirs = Teams.import(TEAM) ?? [];
    expect(ours.map((s) => [s.species, s.item, s.ability, s.nature, s.moves])).toEqual(
      theirs.map((s) => [s.species, s.item || null, s.ability || null, s.nature || null, s.moves]),
    );
  });

  it('round-trips to the exact text showdown exports', () => {
    const { members, problems } = toMembers(parseShowdown(TEAM), lookup);
    expect(problems).toEqual([]);
    expect(clean(exportTeam(members))).toBe(clean(Teams.export(Teams.import(TEAM) ?? [])));
  });

  it('leaves out unknown names and says why', () => {
    const text = 'Garchomp @ Choice Scraf\nAbility: Rough Skin\n- Earthquake\n- Earthquake\n- Flamethrowr\n\nFakemon\n- Tackle';
    const { members, problems } = toMembers(parseShowdown(text), lookup);
    expect(members.length).toBe(1);
    expect(members[0].item).toBeNull();
    expect(members[0].moves).toEqual(['Earthquake']);
    expect(problems).toEqual([
      'Garchomp: no move called "Flamethrowr", so it was left out.',
      'Garchomp: no item called "Choice Scraf", so it was left out.',
      '"Fakemon" isn\'t a Pokémon PokeLab knows, so it was left out.',
    ]);
  });

  it('keeps evs, ivs and level within the limits', () => {
    const text = 'Garchomp\nLevel: 120\nEVs: 252 HP / 252 Atk / 252 Spe\nIVs: 40 Atk';
    const { members, problems } = toMembers(parseShowdown(text), lookup);
    expect(members[0].evs).toEqual({ hp: 252, atk: 252, def: 0, spa: 0, spd: 0, spe: 6 });
    expect(members[0].ivs.atk).toBe(31);
    expect(members[0].level).toBe(100);
    expect(problems.length).toBe(3);
  });

  it('reports fields pokelab does not store and caps the team at six', () => {
    const one = 'Pikachu (F)\nShiny: Yes\n- Thunderbolt';
    const { members, problems } = toMembers(parseShowdown(Array(7).fill(one).join('\n\n')), lookup);
    expect(members.length).toBe(6);
    expect(members.map((m) => m.slot)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(problems[0]).toBe('The text has 7 Pokémon. Only the first 6 were imported.');
    expect(problems[1]).toBe("Pikachu: PokeLab doesn't store Gender yet, so it was left out.");
  });

  it('reads move lines written without a dash and reports other unknown lines', () => {
    const { members, problems } = toMembers(parseShowdown('Pikachu\nThunderbolt\nNot a real line\n- Volt Switch'), lookup);
    expect(members[0].moves).toEqual(['Volt Switch', 'Thunderbolt']);
    expect(problems).toEqual(['Pikachu: "Not a real line" wasn\'t understood, so it was left out.']);
  });

  it('keeps shiny both ways', () => {
    const { members } = toMembers(parseShowdown('Pikachu\nShiny: Yes\n- Thunderbolt\n\nRaichu\nShiny: No'), lookup);
    expect(members.map((m) => m.shiny)).toEqual([true, false]);
    expect(exportMember(members[0])).toContain('Shiny: Yes');
    expect(exportMember(members[1])).not.toContain('Shiny');
  });
});
