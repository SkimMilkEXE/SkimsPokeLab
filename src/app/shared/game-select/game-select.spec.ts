import { TestBed } from '@angular/core/testing';
import { GameVersion } from '../../core/team-list';
import { GameSelect } from './game-select';

const game = (key: string, generation: number): GameVersion => ({ key, name: key, versionGroup: key, generation, pokedexes: [] });

describe('GameSelect', () => {
  const setup = (value = '') => {
    const fixture = TestBed.createComponent(GameSelect);
    fixture.componentRef.setInput('versions', [game('red', 1), game('blue', 1), game('platinum', 4)]);
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
    const [groups, games] = fixture.nativeElement.querySelectorAll('select') as NodeListOf<HTMLSelectElement>;
    const pick = (select: HTMLSelectElement, v: string) => {
      select.value = v;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    return { fixture, groups, games, pick };
  };

  it('shows only the picked generation and clears a game from another one', () => {
    const { fixture, groups, games, pick } = setup('platinum');
    expect(groups.value).toBe('Generation 4');
    pick(groups, 'Generation 1');
    expect([...games.options].map((o) => o.value)).toEqual(['', 'red', 'blue']);
    expect(fixture.componentInstance.value()).toBe('');
    pick(games, 'blue');
    expect(fixture.componentInstance.value()).toBe('blue');
  });

  it('waits for a generation before listing games', () => {
    const { games } = setup();
    expect(games.disabled).toBe(true);
  });
});
