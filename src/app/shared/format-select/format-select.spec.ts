import { TestBed } from '@angular/core/testing';
import { ShowdownService } from '../../services/showdown.service';
import { FormatSelect } from './format-select';

const FORMATS = [
  { id: 'gen9ou', name: '[Gen 9] OU', gen: 9 },
  { id: 'gen9vgc2026', name: '[Gen 9] VGC 2026', gen: 9 },
  { id: 'gen4ou', name: '[Gen 4] OU', gen: 4 },
];

describe('FormatSelect', () => {
  const setup = async (value: string) => {
    TestBed.configureTestingModule({ providers: [{ provide: ShowdownService, useValue: { formats: () => Promise.resolve(FORMATS) } }] });
    const fixture = TestBed.createComponent(FormatSelect);
    fixture.componentRef.setInput('value', value);
    await fixture.whenStable();
    fixture.detectChanges();
    const [gens, formats] = fixture.nativeElement.querySelectorAll('select') as NodeListOf<HTMLSelectElement>;
    const pick = (select: HTMLSelectElement, v: string) => {
      select.value = v;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    return { fixture, gens, formats, pick };
  };

  it('lists one generation at a time, newest first, without the [Gen] prefix', async () => {
    const { fixture, gens, formats, pick } = await setup('gen4ou');
    expect([...gens.options].map((o) => o.text)).toEqual(['No format', 'Generation 9', 'Generation 4']);
    expect(gens.value).toBe('4');
    pick(gens, '9');
    expect([...formats.options].map((o) => o.text)).toEqual(['Format', 'OU', 'VGC 2026']);
    expect(fixture.componentInstance.value()).toBe('');
    pick(formats, 'gen9ou');
    expect(fixture.componentInstance.value()).toBe('gen9ou');
  });

  it("keeps a format Showdown doesn't know", async () => {
    const { gens, formats } = await setup('gen9madeup');
    expect(gens.value).toBe('unknown');
    expect(formats.value).toBe('gen9madeup');
  });
});
