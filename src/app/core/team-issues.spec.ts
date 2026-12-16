import { Dex } from '@pkmn/sim';
import { chartFromShowdown } from './analysis';
import { teamIssues } from './team-issues';

const chart = chartFromShowdown(Dex.forGen(9).types.all().filter((t) => !t.isNonstandard));

const mawile = { name: 'Mawile', types: ['steel', 'fairy'], ability: 'Intimidate' };
const empoleon = { name: 'Empoleon', types: ['water', 'steel'], ability: 'Torrent' };
const lucario = { name: 'Lucario', types: ['fighting', 'steel'], ability: 'Justified' };
const zapdos = { name: 'Zapdos', types: ['electric', 'flying'], ability: 'Static' };

describe('teamIssues', () => {
  it('needs at least two members', () => {
    expect(teamIssues(chart, [], 9)).toEqual([]);
    expect(teamIssues(chart, [mawile], 9)).toEqual([]);
  });

  it('puts the widest shared weakness first, with the members it hits', () => {
    const issues = teamIssues(chart, [mawile, empoleon, lucario, zapdos], 9);
    expect(issues[0]).toEqual({
      kind: 'shared-weakness',
      severity: 'warning',
      title: 'Shared Ground weakness',
      detail: '3 members are weak to Ground attacks, and only 1 resists them.', // zapdos is immune
      types: ['ground'],
      members: ['Mawile', 'Empoleon', 'Lucario'],
    });
  });

  it('flags two weaknesses only when nothing resists them', () => {
    const titles = teamIssues(chart, [mawile, empoleon, lucario, zapdos], 9).map((i) => i.title);
    expect(titles).toContain('Shared Fire weakness'); // mawile and lucario, no fire resist
    expect(titles).not.toContain('Shared Ice weakness'); // only zapdos is weak, and steel resists it
  });

  it('lists the types the members own types miss, last', () => {
    const issues = teamIssues(chart, [mawile, empoleon, lucario, zapdos], 9);
    expect(issues.at(-1)).toMatchObject({ kind: 'stab-gap', severity: 'improvement' });
    expect(issues.at(-1)?.types.sort()).toEqual(['electric', 'ghost', 'poison', 'psychic']);
  });

  it('counts abilities', () => {
    const bronzong = { name: 'Bronzong', types: ['steel', 'psychic'], ability: 'Heatproof' };
    const titles = (ability: string) => teamIssues(chart, [mawile, empoleon, { ...bronzong, ability }], 9).map((i) => i.title);
    expect(titles('Heatproof')).toContain('Shared Ground weakness'); // three weak
    expect(titles('Levitate')).not.toContain('Shared Ground weakness'); // two weak, and levitate resists it
  });
});
