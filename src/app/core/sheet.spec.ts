import { makeMember, makeTeam } from '../data/test-teams';
import { defaultLayout, sheetFields, sheetText } from './sheet';

const header = { trainer: 'Skim', teamName: 'Rain', label: 'VGC 2025 Reg H' };

describe('team sheet', () => {
  const team = makeTeam('a', { members: [makeMember(1, 'Pelipper'), { ...makeMember(0), nickname: 'Sparky' }] });

  it('never shows nature, evs or ivs on the open sheet', () => {
    expect(sheetFields('open', 'competitive')).toEqual({ nature: false, spread: false });
    const text = sheetText(header, team, 'open');
    expect(text).not.toMatch(/Nature|EVs|IVs|Timid/);
    expect(text).toContain('Sparky (Pikachu) @ Light Ball\nAbility: Static\nLevel: 50\nTera Type: Electric\nMoves: Thunderbolt, Volt Switch, Grass Knot, Protect');
  });

  it('shows everything on the full sheet, in slot order', () => {
    const text = sheetText(header, team, 'full');
    expect(text.startsWith('Rain\nTrainer: Skim\nFormat: VGC 2025 Reg H\n\nSparky')).toBe(true);
    expect(text).toContain('Nature: Timid\nEVs: 4 HP / 252 SpA / 252 Spe\nIVs: 0 Atk\nMoves:');
    expect(text.indexOf('Pelipper')).toBeGreaterThan(text.indexOf('Sparky'));
  });

  it('keeps evs and ivs off a playthrough sheet', () => {
    const run = makeTeam('b', { mode: 'normal', format: null, game: 'emerald', members: [makeMember(0, 'Mudkip')] });
    const text = sheetText({ ...header, label: 'Emerald' }, run, 'full');
    expect(text).toContain('Game: Emerald');
    expect(text).toContain('Nature: Timid');
    expect(text).not.toMatch(/EVs|IVs/);
  });

  it('starts vgc formats on the open sheet', () => {
    expect(defaultLayout(makeTeam('c', { format: 'gen9vgc2025regh' }))).toBe('open');
    expect(defaultLayout(makeTeam('d', { format: 'gen9ou' }))).toBe('full');
  });
});
