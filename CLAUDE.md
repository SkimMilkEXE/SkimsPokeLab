# CLAUDE.md

Guidance for Claude when working in this repository.

## Project

**Skim's PokeLab** (by SkimMilk.EXE), a **Windows** desktop app for planning Pokémon teams. macOS and Linux may come later. Repo and package name: `skims-pokelab`; app identifier: `dev.skimmilkexe.pokelab`.

It has **three modes**, chosen per team:

1. **Competitive:** Showdown formats with real legality, full EV/IV editing, damage calcs, and a helper based on Smogon usage stats (teammate suggestions, threat check, role checklist, set auto-fill).
2. **Normal run:** plan a playthrough team for a specific game: only catchable Pokémon, where to catch them, evolutions, and a helper for upcoming gym coverage.
3. **Nuzlocke (version 2):** track a run (encounters, box, graveyard, level caps) with a helper that picks the best six from living Pokémon for the next boss using damage calcs.

All modes share one full team builder: My teams, Team screen, in-depth Editor, Pokédex (with forms), Analysis (type matchups, attack coverage, speed order), damage calc, and Showdown import/export.

**No AI or LLM features.** Every suggestion comes from rules and data, and must show *why* with real numbers.

The full design is in `docs/Skims PokeLab Desktop App Plan.md`. Read it before starting a new feature, and follow its milestones.

## Stack

- **UI:** Angular (latest), standalone components, signals, SCSS. No NgModules and no UI component library.
- **Desktop shell:** Tauri 2 (`src-tauri/`, Rust). Plugins: `sql` (SQLite), `updater`, `process`, `dialog`, `fs`, `store`.
- **Showdown rules and data:** `@pkmn/sim` (formats, `TeamValidator`, learnsets, `Teams` import/export), `@pkmn/dex`.
- **Damage calc:** `@smogon/calc`.
- **Usage stats:** Smogon monthly "chaos" JSON (`smogon.com/stats`) or `data.pkmn.cc`, imported into SQLite.
- **Dex and game data:** PokéAPI CSVs and sprites (per-game Pokédexes, learnsets, evolutions, encounters), prebuilt by `scripts/build-data.mjs` into `src/assets/data/`.
- **Curated game data:** boss teams, level caps and area order per game in `data/games/<game>/` (JSON, with sources).

## Commands

| Task | Command |
| --- | --- |
| Install | `npm ci` |
| Run the desktop app (dev) | `npm run tauri dev` |
| Run the UI only in a browser | `npm start` (Tauri APIs unavailable; use the mock repositories) |
| Unit tests | `npm test` |
| Lint | `npm run lint` |
| Rebuild bundled dex data + sprite sheet | `npm run build-data` |
| Production build / installers | `npm run tauri build` |
| Release | bump version in `src-tauri/tauri.conf.json` and `package.json`, then `git tag vX.Y.Z && git push --tags` |

Run `npm test` and `npm run lint` before saying a change is done.

## Layout

```
src/app/
  core/        pure TypeScript, no Angular, no Tauri: models, stat formulas, type chart,
               helper scoring, role detection, Showdown text, name mapping
  data/        repositories (SQL via Tauri), migrations, stats importer/update service
  services/    ShowdownService, CalcService, HelperService, UpdateService
  workers/     calc.worker.ts (bulk damage calcs for the threat check)
  pages/       teams, team, editor, dex, analysis, threats, calc, sheet, share, settings,
               run (Normal run), nuzlocke (encounters, box, graveyard, bosses)
  shared/      sprite, type chip, stat bars, pickers, "why" tooltip
src-tauri/     Rust shell, tauri.conf.json, capabilities/, stats_import command
scripts/       build-data.mjs
docs/          plans and design notes
```

## Rules

### Architecture
- **Keep game logic in `core/`.** Stat calculation, type effectiveness, scoring and parsing must be plain functions with unit tests and no Angular or Tauri imports. Components stay thin.
- **All database access goes through repositories in `data/`.** Components and services never write SQL.
- **Every repository has an in-memory mock** so the UI runs in a plain browser (`npm start`) and in tests.
- **Heavy work stays off the UI thread:** bulk damage calcs run in `calc.worker.ts`; large stats imports run in the Rust `stats_import` command or a worker, inside one SQL transaction.
- **Lazy-load `@pkmn/sim`.** It's several MB; the app should open fast.

### Database
- **Never edit an existing migration.** Add a new numbered migration in `data/migrations/` and bump `schema_version`.
- **Never write a migration that drops or rewrites user tables** (`teams`, `team_members`, `folders`) without migrating the data. Users' saved teams must survive every update.
- Save the current team to SQLite before anything that can close the app (installing an update, quitting).

### Modes
- **Every team has a `mode`** (`competitive`, `normal`, `nuzlocke`). Screens and helpers read the mode; never assume Competitive.
- **Competitive-only fields** (EVs, IVs, tiers, legality, usage %) are hidden by default in Normal run and Nuzlocke, behind a "Show advanced" toggle. Don't delete the data, just hide it.
- **Mode rules live in `core/`** as plain, tested functions: Nuzlocke rules (first encounter per area, dupes/shiny/species clauses, dead means unusable) and level caps.
- **Nuzlocke is version 2.** Don't start Nuzlocke work until the version 1 milestones in the plan are done, unless Richard says otherwise.
- **Stretch goals** (plan section 16: Platinum Together support, ROM hacks, group runs, save file import) come after version 2. Don't start them unless Richard asks.
- **Never bundle, download or launch any game or ROM** (including Platinum Together). The app is a companion tool; link to games' own sites instead. Save file import, if built, is read-only.
- **ROM hacks** live in `data/games/<hack>/` as a `manifest.json` plus override files applied on top of the base game's data. Never copy a hack's whole dataset when only differences are needed. Record the hack version and sources, and never link to ROM or patch download sites.

### Team sheet
- The sheet is **read-only** except trainer name, team name and format label; all other data comes from the team.
- **Open team sheet** layout must never show EVs, IVs or nature (VGC public sheets hide them). Only the Full layout shows them.
- Keep a print stylesheet (`@media print`) so printing shows just the sheet, with no app navigation.

### Helper
- Every suggestion must carry its reasons (usage %, teammate score, threats answered, calc results) and the data source (format, month, rating cutoff).
- Hide or flag suggestions based on small samples (below the minimum battle count in Settings).
- Scoring weights live in one config object in `core/`, not scattered through code.

### Data and licensing
- **Curated game data (`data/games/`) must be sourced.** Every file records its source URL (for example Bulbapedia). **Never invent or guess boss teams, levels or level caps.** If data isn't verified, mark it as unverified rather than filling it in. Boss data differs between versions (Emerald vs. Ruby/Sapphire), so store it per game.
- Bulbapedia content is Creative Commons BY-NC-SA: fine for this free app with attribution in the About screen.
- **Smogon has no official API.** Download stats at most once a month per format, cache them in SQLite, set a clear `User-Agent`, and never fetch on a user click.
- **Usage-stats data is fine to use. Smogon's written analysis sets are copyrighted** and need Smogon's permission. Don't add them (or `@smogon/sets` "dex" data) unless the plan says permission was granted.
- **Names differ between sources** (PokéAPI `raichu-alola`, Showdown `Raichu-Alola`, Smogon stats). Always convert through the mapping in `core/names.ts`; never compare raw names.
- Keep credits for PokéAPI, Pokémon Showdown (`@pkmn`), `@smogon/calc`, Smogon and Bulbapedia, plus the Nintendo / Game Freak / The Pokémon Company trademark notice. The app is free and non-commercial.

### Security and secrets
- **Never commit or print the updater signing key** (`*.key`) or any `.env` contents. They live in GitHub Actions secrets.
- Keep `src-tauri/capabilities/default.json` minimal: only the plugin permissions and file paths the app actually uses.

### Platform
- **Windows only for now**, but keep code portable: no hard-coded Windows paths, no Windows-only crates or APIs. Use Tauri's path APIs (app data folder) for file locations.
- Ship the **NSIS** installer only (`bundle.targets: ["nsis"]`).

### Code style
- TypeScript `strict` on. No `any` without a comment explaining why.
- Angular: standalone components, signals for state, `inject()` over constructor injection, OnPush change detection.
- File names in kebab-case (`team-repository.ts`); one component per folder.
- Use Showdown's stat order everywhere: `hp, atk, def, spa, spd, spe`.

## Testing

- Unit-test everything in `core/`: stat formula edge cases (Shedinja HP, nature 1.1/0.9, level 1/50/100), type chart by generation, Showdown text round-trips, helper scoring, Nuzlocke rules (dupes clause, level caps).
- Validate every `data/games/*.json` file against a schema in tests (required fields, real species names, levels 1–100).
- Test repositories against an in-memory SQLite or the mock.
- Before a release, test updating from the previous version on Windows 10 and 11 (see the plan's auto-updates section).

## Working with Richard

Richard is the developer. He knows Angular from Revature training and is newer to Tauri, Rust and SQLite.
- When you introduce a new concept (a Tauri plugin, a migration, a Web Worker), explain it in a short readable paragraph: what it is, then an example from this codebase.
- Prefer small, reviewable changes, and say which milestone a change belongs to.
- Ask before adding a new dependency, changing the database schema, or touching the release workflow.
