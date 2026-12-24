import { SUGGEST_WEIGHTS } from './suggest';
import { CutoffChoice, USAGE_LIMITS } from './usage';

// the user's settings (plan 7: rating cutoff, minimum sample, helper weights). defaults come from the config objects
// they override, so each default still lives in one place

export const WEIGHT_KEYS = ['synergy', 'threats', 'roles', 'types', 'usage'] as const;
export type WeightKey = (typeof WEIGHT_KEYS)[number];

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number]; // system follows the windows light/dark setting

export interface AppSettings {
  cutoff: CutoffChoice;
  minBattles: number; // usage on fewer teams is flagged and left out of suggestions
  weights: Record<WeightKey, number>; // teammate suggestion parts, 0 turns one off
  theme: Theme;
  checkUpdates: boolean; // look for a new app version on launch
  dyslexiaFont: boolean; // opendyslexic instead of rubik everywhere
  trainerName: string; // shown to your soul link partner in share codes
}

export const SETTING_LIMITS = { minBattles: { min: 0, max: 100000 }, weight: { min: 0, max: 3 } };

export const DEFAULT_SETTINGS: AppSettings = {
  cutoff: 'second',
  minBattles: USAGE_LIMITS.smallSample,
  weights: Object.fromEntries(WEIGHT_KEYS.map((k) => [k, SUGGEST_WEIGHTS[k]])) as Record<WeightKey, number>,
  theme: 'system',
  checkUpdates: true,
  dyslexiaFont: false,
  trainerName: '',
};

const CUTOFFS: CutoffChoice[] = ['second', 'highest', 'all'];
const clamp = (value: unknown, { min, max }: { min: number; max: number }, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

// saved settings (from localStorage, possibly old or hand-edited) made safe: unknown values fall back to the defaults
export function readSettings(raw: unknown): AppSettings {
  const saved = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof AppSettings, unknown>>;
  const weights = (saved.weights && typeof saved.weights === 'object' ? saved.weights : {}) as Partial<Record<WeightKey, unknown>>;
  return {
    cutoff: CUTOFFS.includes(saved.cutoff as CutoffChoice) ? (saved.cutoff as CutoffChoice) : DEFAULT_SETTINGS.cutoff,
    minBattles: Math.round(clamp(saved.minBattles, SETTING_LIMITS.minBattles, DEFAULT_SETTINGS.minBattles)),
    weights: Object.fromEntries(WEIGHT_KEYS.map((k) => [k, clamp(weights[k], SETTING_LIMITS.weight, DEFAULT_SETTINGS.weights[k])])) as Record<WeightKey, number>,
    theme: THEMES.includes(saved.theme as Theme) ? (saved.theme as Theme) : DEFAULT_SETTINGS.theme,
    checkUpdates: typeof saved.checkUpdates === 'boolean' ? saved.checkUpdates : DEFAULT_SETTINGS.checkUpdates,
    dyslexiaFont: typeof saved.dyslexiaFont === 'boolean' ? saved.dyslexiaFont : DEFAULT_SETTINGS.dyslexiaFont,
    trainerName: typeof saved.trainerName === 'string' ? saved.trainerName.trim().slice(0, 40) : DEFAULT_SETTINGS.trainerName,
  };
}
