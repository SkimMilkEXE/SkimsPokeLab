import { Injectable, signal } from '@angular/core';
import { AppSettings, DEFAULT_SETTINGS, readSettings } from '../core/settings';

const SETTINGS_KEY = 'pokelab.settings';

// the user's settings, kept in localStorage (small, per machine, no database migration needed)
@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly value = signal<AppSettings>(load());

  update(patch: Partial<AppSettings>): void {
    const next = readSettings({ ...this.value(), ...patch });
    this.value.set(next);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  }

  resetWeights(): void {
    this.update({ weights: DEFAULT_SETTINGS.weights });
  }
}

function load(): AppSettings {
  try {
    return readSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null'));
  } catch {
    return DEFAULT_SETTINGS; // unreadable json: start from the defaults
  }
}
