import { DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { AppSettings, DEFAULT_SETTINGS, readSettings } from '../core/settings';

const SETTINGS_KEY = 'pokelab.settings';

// the user's settings, kept in localStorage (small, per machine, no database migration needed)
@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly value = signal<AppSettings>(load());
  private readonly root = inject(DOCUMENT).documentElement;

  // puts the theme on <html> for styles.scss. system removes it so prefers-color-scheme decides (index.html does this before startup too)
  constructor() {
    effect(() => {
      const theme = this.value().theme;
      if (theme === 'system') delete this.root.dataset['theme'];
      else this.root.dataset['theme'] = theme;
    });
    // the dyslexia font swaps the font tokens in styles.scss (index.html does this before startup too)
    effect(() => {
      if (this.value().dyslexiaFont) this.root.dataset['font'] = 'dyslexic';
      else delete this.root.dataset['font'];
    });
  }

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
