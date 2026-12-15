import { makeMember } from '../data/test-teams';
import { problemsByMember } from './legality';

describe('problemsByMember', () => {
  const mew = makeMember(0, 'Mew');
  const mewtwo = makeMember(1, 'Mewtwo');
  const nicked = { ...makeMember(2, 'Koraidon'), nickname: 'Chompy' };

  it('gives each message to the member it names', () => {
    const { bySlot, team } = problemsByMember(
      [
        "Mewtwo can't learn Spore.",
        "Mew's move Spore is banned by Sleep Moves Clause.",
        'Chompy (Koraidon) is tagged Uber, which is banned.',
        'You are limited to one of each Pokémon by Species Clause.',
      ],
      [mew, mewtwo, nicked],
    );
    expect(bySlot.get(0)).toEqual(["Mew's move Spore is banned by Sleep Moves Clause."]);
    expect(bySlot.get(1)).toEqual(["Mewtwo can't learn Spore."]);
    expect(bySlot.get(2)).toEqual(['Chompy (Koraidon) is tagged Uber, which is banned.']);
    expect(team).toEqual(['You are limited to one of each Pokémon by Species Clause.']);
  });

  it('gives a message to every member sharing the name', () => {
    const { bySlot } = problemsByMember(["Mew can't learn Spore."], [mew, { ...mew, slot: 3 }]);
    expect([...bySlot.keys()]).toEqual([0, 3]);
  });
});
