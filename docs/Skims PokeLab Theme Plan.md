# Skim's PokeLab Theme Plan

A visual rework that adds a dark theme next to the current light one, and fixes three complaints about today's look: it's **too flat**, the **spacing is cramped and uneven**, and the **navigation feels awkward**.

This happens before Milestone 7 ships version 1.

## Ground rules

- **Layout may change, behaviour may not.** Templates can be regrouped (app bar, menus, cards), but every action works as before, and components stay OnPush with signals.
- **No UI library, no web fonts, no new dependencies.**
- **Keep the current token names.** `--specimen`, `--glass`, `--ink`, `--ink-muted`, `--line`, `--reagent`, `--mode-*` and `--danger` are used about 300 times. Each one gets a dark value, and new tokens only cover what's missing.
- **Every color comes from a token.** No hex or rgb values in component SCSS. The one exception is the type chip palette, which is part of each type's identity.
- **Printing is always light.** The team sheet prints on white paper whatever the theme is.
- **Contrast:** at least 4.5:1 for text, and 3:1 for borders, bars and focus rings, in both themes. All values below were checked with a script.

## Design direction

### Subject

The app already has a lab vocabulary: the page is the *specimen* bench, panels are *glass* slides, the highlight color is the *reagent*, and each team row shows a six-slot *rack*. The rework leans into that instead of inventing a new look. PokeLab is a bench where you study six specimens side by side.

The audience is players planning a team. The app's main job is reading and comparing numbers about six Pokémon quickly (stats, matchups, damage %) and then acting on them. So data reads first, and decoration only appears where it carries information.

### Color

Each theme has a base of four named colors, plus the three mode colors from the app icon (Great Ball blue, reagent teal, Poké Ball red).

| Name | Role | Light (bench by day) | Dark (bench at night) |
| --- | --- | --- | --- |
| Specimen | page | `#eef3f1` pale mint bench paper | `#17191a` neutral graphite |
| Glass | panels | `#ffffff` | `#202324` |
| Ink | text | `#17282b` | `#e6e8e9` |
| Reagent | focus, selection, primary action in dark | `#12877f` | `#3cc9bc` |

The dark theme is neutral graphite, not black and not tinted. Teal appears only as the reagent accent, so color always means something.

### Type

**Rubik** for everything, bundled with the app through `@fontsource/rubik` (latin subset, weights 400, 500, 700 and 800, loaded in `angular.json`). It's licensed under the SIL Open Font License. Segoe UI is the fallback.

- Headings (`h1`, `h2`) use weight 800 with slightly tight letter spacing, so screen titles on the band read like a label.
- Buttons, tabs and names use 600 to 700. Running text uses 400.
- Numbers use `tabular-nums`, so stat columns and damage ranges line up like an instrument readout.

The scale uses a 1.25 ratio from a 15px body size:

| Step | Size | Use |
| --- | --- | --- |
| `--text-xs` | 0.8rem | chips, table heads, footnotes |
| `--text-s` | 0.875rem | secondary text, buttons |
| body | 1rem (15px) | running text |
| `--text-l` | 1.25rem | `h2`, panel titles |
| `--text-xl` | 1.563rem | big readouts (damage %, final stats) |
| `--text-2xl` | 1.953rem | `h1` off the band |
| band `h1` | 2.25rem | screen titles and the team name on the band |

Section labels (`h3`) use sentence case at body size, semibold, in `--ink-muted`. No all-caps labels anywhere.

### Layout

Every gap comes from one scale (`--space-1` to `--space-6`), replacing one-off values like `0.35rem` and `0.55rem`.

Navigation is one **app bar** (`app.html`), pinned to the top of every screen: the brand, **My teams**, the dropdown menus, and **Settings** on the far right.

- The menus come from `NAV_MENUS` in `core/nav-menu.ts`. Today that's **Team** (Overview, Team sheet) and **Tools** (Analysis, Damage calc, Threat check, and the standalone Type chart and Coverage calc). To add a screen, add one item: `screen` for one that works on the open team, `path` for a standalone tool such as a future stat calculator.
- **Nuzlocke** is a top-level link to the runs list. Run screens (Encounters, Box, Graveyard, Bosses) use the Nuzlocke red band and the same panels, pills and type chips as the rest of the app, so a run feels like part of the lab, not a separate tool.
- **Team** only shows while a team is open. Team tools still show in **Tools** without a team, disabled with "Open a team first". Items with `modes` only show for those team modes (Threat check is Competitive only).
- The dropdowns are native popovers (Esc and clicking outside close them), placed under their button with CSS anchor positioning. They need no library.

Text stays left-aligned everywhere, and numbers are right-aligned in tables.

```
┌──────────────────────────────────────────────────────────────┐
│ Skim's PokeLab   My teams   Team ▾   Tools ▾        Settings │  app bar (sticky)
├──────────────────────────────────────────────────────────────┤
│ Rain Balance                       Save as file  Showdown text │  name + actions
│ ▮ Competitive   Format [OU ▾]                                │
│ ┌ card ─────────┐ ┌ card ─────────┐ ┌ card ───────┐ ┌helper┐ │
│ │ (dish) name   │ │               │ │             │ │sticky│ │
│ │ ...           │ │               │ │             │ │      │ │
│ └▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓┘ └▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓┘ └▓▓▓▓▓▓▓▓▓▓▓▓▓┘ └──────┘ │  ▓ mode-colored reagent line
└──────────────────────────────────────────────────────────────┘
```

### The band

Every screen opens with a full-width colored **band** under the app bar, holding the screen title and its main actions. It's the app's personality: big Rubik 800 titles, white text, a faint ring in the corner, and gold (`--gold`, `#ffcb05`) for the main button and selected items.

- The band takes the team's mode color: blue for Competitive, teal for Normal run, red for Nuzlocke. My teams and Settings use the home red. The colors come from `[data-mode]` in `styles.scss` (`--band`).
- Inside the band, tokens are overridden, so existing buttons, inputs and chips adapt without new classes. Inputs and selects turn solid white, and `.quiet` buttons become white-tinted pills.
- Team and Editor add `.rise` to the content below the band, so the cards overlap the band's bottom edge. Title-only bands (Analysis, Calc, Threats, Sheet, Settings) use `.band.slim`.
- Cards a user can open (team rows, member cards, editor tiles) get a gold outline on hover.

### Principles

1. **One bold thing: the rack.** The six slots on My teams become test tubes, with rounded bottoms and a band of the team's mode color settled at the bottom of each filled slot. Empty slots are dashed outlines of a tube. That way, how full and what kind each team is can be read at a glance. The Team screen echoes it with a mode-colored line along the bottom of each member card. Nothing else on screen gets that much color.
2. **Depth.** Panels get a 1px border and a faint inner highlight along their top edge. Member cards also get a soft `--lift` shadow so they sit above the band. Dialogs and popovers use the stronger `--float` shadow.
3. **The radius follows the size of the object.** Controls use 10px, panels 18px, dialogs 20px. Radius never varies at random.
4. **Navigation looks different from actions.** Links to another screen (Analysis, Damage calc, Team sheet) are outlined. Actions on this screen (Save as file, Random team) are plain text buttons. The single main action on a screen is filled.
5. **Numbers are the content.** Stats, levels, damage ranges and counts use tabular figures, and the most important number on a screen gets `--text-xl`.
6. **Motion only answers the user.** 120 ms color and border transitions on hover and focus, and nothing that runs on its own. The existing `prefers-reduced-motion` rule turns transitions off.

### Review against generic defaults

Before building, I checked the first draft of this plan against looks that show up in every generated app, and changed what read as a default:

| First draft | Changed to | Why |
| --- | --- | --- |
| `h3` section labels in uppercase with letter spacing | Sentence case, semibold, muted | Tracked-out all-caps labels are template chrome, and they're harder to read. |
| Team cards lift with a hover shadow, with the same shadow on every panel | No resting shadows. A glass edge highlight, and shadows only on floating layers | Identical shadowed rounded cards is the "SaaS card kit" look. A shadow should mean something. |
| Dark background `#0f1a1c` (tinted near-black) with one teal accent | Neutral graphite `#17191a` (Richard turned down a teal slate as too blue), with the three mode colors and the type colors carrying hue | A tinted near-black with one bright accent is the default dark look. |
| A mode-color strip on the top of every card, plus mode underlines on headers | Mode color used heavily in one place (the rack tubes and the card bottom line) | Spend the boldness once; repeated accents become noise. |
| A separate `ThemeService` and a switch in the My teams rail | `theme` is a field of `AppSettings`, set on the Settings screen | The Settings screen now exists, so it's the obvious home. It's also less code, and validation lives in `core/` with the other settings. |

## How the theme switch works

| Piece | What it does |
| --- | --- |
| `core/settings.ts` | `AppSettings` gets `theme: 'system' \| 'light' \| 'dark'`, default `system`. `readSettings` falls back to `system` for a missing or unknown value. Tested in `settings.spec.ts`. |
| `SettingsService` | An `effect` sets `data-theme` on `<html>` from `value().theme`. `system` removes the attribute, so `prefers-color-scheme` decides. |
| Inline script in `src/index.html` | Reads `pokelab.settings` and sets `data-theme` before Angular starts, so the window doesn't flash light before turning dark. |
| `color-scheme` | Set per theme so native scrollbars, `<select>` lists and range inputs follow it. |
| Settings screen | A new **Appearance** panel at the top with three radio choices, **Match Windows**, **Light** and **Dark**, styled like the existing cutoff choices. |

The theme is a per-computer UI preference, so it stays in localStorage with the other settings. It doesn't need a database migration.

## Tokens

### Existing tokens

| Token | Role | Light | Dark |
| --- | --- | --- | --- |
| `--specimen` | page background | `#eef3f1` | `#17191a` |
| `--glass` | panels, cards | `#ffffff` | `#202324` |
| `--ink` | main text | `#17282b` | `#e6e8e9` |
| `--ink-muted` | secondary text | `#56696c` | `#9ca3a6` |
| `--line` | borders, dividers | `#c3d4d1` | `#363b3d` |
| `--reagent` | focus, selection | `#12877f` | `#3cc9bc` |
| `--mode-competitive` | Competitive accent | `#2f6bd8` | `#6f9ff3` |
| `--mode-normal` | Normal run accent | `#17a097` | `#3cc9bc` |
| `--mode-nuzlocke` | Nuzlocke accent | `#e3350d` | `#ff6e4d` |
| `--danger` | errors, delete | `#c12d0b` | `#ff7a5c` |

The light `--reagent` darkens slightly (from `#17a097`) so it passes 4.38:1 as a focus ring and link color. `--mode-normal` keeps the icon's teal because it's only used for bars and borders (3.2:1), never small text.

### New tokens

| Token | Role | Light | Dark |
| --- | --- | --- | --- |
| `--sunken` | inputs, stat bar tracks, table stripes | `#f4f7f6` | `#121415` |
| `--raised` | dialogs, popovers | `#ffffff` | `#2a2e30` |
| `--glass-edge` | inner top highlight on panels | `inset 0 1px 0 rgb(255 255 255 / 80%)` | `inset 0 1px 0 rgb(255 255 255 / 5%)` |
| `--on-accent` | text on filled buttons | `#ffffff` | `#121415` |
| `--primary-fill` | filled main action | `var(--ink)` | `var(--reagent)` |
| `--warn` | soft warnings (replaces `#d89a1e`) | `#9a6406` | `#e7ad45` |
| `--good-bg` / `--good-ink` | "resists" cells in Analysis | `#d3eeeb` / `#0f6f68` | `#1c3a37` / `#86e3d9` |
| `--bad-bg` / `--bad-ink` | "weak" cells in Analysis | `#f7d8d0` / `#8a2408` | `#47231a` / `#ffb19c` |
| `--scrim` | backdrop behind pickers | `rgb(23 40 43 / 45%)` | `rgb(0 0 0 / 60%)` |
| `--float` | shadow for floating layers only | `0 10px 30px rgb(23 40 43 / 16%)` | `0 10px 30px rgb(0 0 0 / 50%)` |
| `--chip-ink` | text on light type chips | `#17282b` | `#17282b` |

`--chip-ink` fixes a dark-mode bug: light type chips (electric, ice, fairy…) use `var(--ink)` for their text, which turns light in dark mode and becomes unreadable on yellow. Chip text has to stay dark in both themes (8.3–9.9:1).

### Scale tokens (same in both themes)

| Token | Value |
| --- | --- |
| `--space-1` … `--space-6` | `0.25rem`, `0.5rem`, `0.75rem`, `1rem`, `1.5rem`, `2.5rem` |
| `--radius-control` / `--radius-panel` / `--radius-dialog` | `10px` / `18px` / `20px` |
| `--control-h` | `2.5rem`: every button, input and select |
| `--band-home`, `--band-competitive`, `--band-normal`, `--band-nuzlocke` | `#d3262e`, `#2a62c9`, `#0e766e`, `#c42a1a` |
| `--gold` / `--gold-ink` | `#ffcb05` / `#1b1b22`: main action and selection on a band |
| `--band-chip` / `--lift` | white pills on a band / the member card shadow |
| `--text-xs` … `--text-2xl` | see the type scale above |

## Steps

Each step leaves the app building, with `npm test` and `npm run lint` passing, and gets checked with `npm start` in both themes using screenshots.

### Step 1: foundation
- Tokens and global styles in `src/styles.scss`: buttons (filled, plain, outlined link), inputs, the glass panel edge, headings and tabular numbers. Color tokens live in `src/_theme.scss` so the team sheet can reuse the light set.
- The app bar with dropdown menus replaces the per-page back links (and their seven copied `.back` styles).
- The `theme` setting, its `effect`, the `index.html` script, and the Appearance panel on Settings.
- The type chip text fix.
- Stray hex values in analysis, dex picker, move picker and team page get replaced by tokens.

### Step 2: My teams, Team and Settings
- **My teams:** the rack becomes test tubes (this is the one bold element). Also fix the rack overflowing into the **Sheet** link. Folders in the rail get a reagent bar on the active one.
- **Team:** the name sits with its actions, and mode and format go on a row below. Member cards get the glass edge, a round specimen dish for the sprite, move pills, and the mode bottom line. The helper sidebar stays pinned under the app bar and uses the `--warn` token.
- **Settings:** spacing scale and the new Appearance panel.

### Step 3: Editor and pickers
- **Editor:** the six members become slot tiles on the band (gold outline on hover, white for the open one), with a 128px sprite. Stat bars run on a `--sunken` track, final stats use tabular figures, and EVs left becomes a readout.
- **Dex, move and item pickers:** `--scrim` backdrop, `--raised` dialog with `--radius-dialog` and `--float`, a sticky search field, and a `--sunken` hover on rows.

### Step 4: Analysis, Calc, Threats, Sheet
- **Analysis:** matchup cells use `--good-*` and `--bad-*`, with numbers right-aligned in tabular figures.
- **Calc and Threats:** the damage % range is the `--text-xl` readout. Result rows use the glass panel style.
- **Sheet:** stays light on screen in both themes because it stands in for paper, via a local token override on `.sheet`. The `@media print` rules don't change.

### Not in this rework
- Recoloring type chips. Fire, water, grass and psychic chips have white text at only 3.4–3.8:1. This is worth fixing later by darkening those four chip colors slightly, but that changes type identity, so it's your call.

## Checks

- [ ] No hex or rgb values in component SCSS except `type-chip.scss` (`grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(" src/app --include=*.scss`)
- [ ] Every screen in Light, Dark and Match Windows, with Windows set to light and to dark
- [ ] No light flash when the app opens in dark mode (`npm run tauri dev`)
- [ ] Type chips readable in dark mode, especially electric, ice and fairy
- [ ] Team sheet print preview unchanged in both themes
- [ ] Keyboard focus ring visible on every control in both themes
- [ ] `npm test` and `npm run lint` pass
