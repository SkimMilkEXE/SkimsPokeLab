import { formatEvs, STAT_LABELS } from './members';
import { Team, TeamMember, TeamMode } from './models';
import { STAT_KEYS } from './stats';

// the read-only team sheet: which layout to show and its plain-text copy

export type SheetLayout = 'open' | 'full' | 'showdown';

// vgc events use open team sheets, so vgc formats start there; everything else starts on the full sheet
export function defaultLayout(team: Team): SheetLayout {
  return team.mode === 'competitive' && /vgc/.test(team.format ?? '') ? 'open' : 'full';
}

// what a layout may show. an open sheet never shows nature, evs or ivs (vgc public sheets hide them);
// evs and ivs are competitive details, so a playthrough's full sheet leaves them out too
export function sheetFields(layout: SheetLayout, mode: TeamMode): { nature: boolean; spread: boolean } {
  const full = layout === 'full';
  return { nature: full, spread: full && mode === 'competitive' };
}

export interface SheetHeader {
  trainer: string;
  teamName: string;
  label: string; // format or game, as the user wants it printed
}

function memberLines(m: TeamMember, fields: { nature: boolean; spread: boolean }): string[] {
  const name = m.nickname ? `${m.nickname} (${m.species})` : m.species;
  const lines = [m.item ? `${name} @ ${m.item}` : name];
  if (m.ability) lines.push(`Ability: ${m.ability}`);
  lines.push(`Level: ${m.level}`);
  if (m.teraType) lines.push(`Tera Type: ${m.teraType}`);
  if (fields.nature && m.nature) lines.push(`Nature: ${m.nature}`);
  if (fields.spread) {
    lines.push(`EVs: ${formatEvs(m.evs) || 'None'}`);
    const ivs = STAT_KEYS.filter((s) => m.ivs[s] !== 31).map((s) => `${m.ivs[s]} ${STAT_LABELS[s]}`);
    if (ivs.length) lines.push(`IVs: ${ivs.join(' / ')}`);
  }
  lines.push(`Moves: ${m.moves.length ? m.moves.join(', ') : 'None'}`);
  return lines;
}

// the "copy team sheet" text, for chats and forms that want words rather than showdown's format
export function sheetText(header: SheetHeader, team: Team, layout: 'open' | 'full'): string {
  const fields = sheetFields(layout, team.mode);
  const head = [header.teamName, header.trainer && `Trainer: ${header.trainer}`, header.label && `${team.mode === 'competitive' ? 'Format' : 'Game'}: ${header.label}`]
    .filter(Boolean)
    .join('\n');
  const members = [...team.members].sort((a, b) => a.slot - b.slot).map((m) => memberLines(m, fields).join('\n'));
  return [head, ...members].join('\n\n') + '\n';
}
