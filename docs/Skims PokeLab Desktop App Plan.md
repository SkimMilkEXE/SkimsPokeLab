# Skim's PokeLab: Desktop App Plan

A desktop app for **Windows** (macOS and Linux later; see section 15) for planning Pokémon teams, made by SkimMilk.EXE. It's built around **three modes**, one for each way people play:

1. **Competitive:** Showdown formats, legality, EVs/IVs, damage calcs, and a helper driven by Smogon usage stats.
2. **Normal run:** plan a team for a playthrough of a specific game, using only what you can catch there.
3. **Nuzlocke:** track a run (encounters, box, graveyard, level caps) and get help picking the best team from what's alive for the next boss.

All three share one full team builder (everything from the Claude prototype: Pokédex, in-depth editor, type coverage analysis, saved teams, import/export). Each mode has its own built-in helper that explains every suggestion with real numbers.

There's no AI chat. Every suggestion comes from rules and data the user can see.

Built with **Angular** (interface) and **Tauri** (desktop shell), with a local **SQLite** database for teams, runs and Smogon data. Distributed free through GitHub Releases.

---

## 1. What makes it different

Other tools each do one job. Showdown and Pikalytics are competitive. Planners like PokeTeamLab focus on type coverage and Nuzlocke tracking without competitive usage data. Skim's PokeLab covers all three ways of playing in one app, and its helper does real analysis (usage stats, damage calcs, boss matchups) instead of type charts alone.

In Competitive mode, it answers the questions Showdown doesn't:

- "What pairs well with what I've got?"
- "What threats in this format beat my team, and who fixes that?"
- "What's the standard set for this Pokémon?"
- "Is my team missing a role, like hazards, hazard removal, speed control or a pivot?"

Every suggestion shows *why*. For example: "Gholdengo: on 31% of teams with Great Tusk + Kingambit · resists 3 of your top threats · removes your Dragapult problem (Shadow Ball OHKOs 2 of your members; Gholdengo takes 38–45%)."

In Normal run and Nuzlocke modes, it answers questions like "Who should I catch on this route?" and "Which six from my box should I bring to Roxanne at level 15?"

---

## 2. Goals

- **Three modes** (section 4): Competitive, Normal run and Nuzlocke, chosen per team or run.
- **A complete team builder** (section 5): every screen and feature from the prototype, shared by all modes.
- **A helper in every mode:** the competitive helper (section 6) and the Normal run / Nuzlocke helpers (section 4). The helper appears where you're already working, not on a separate page, and always shows *why*.
- **Offline-first:** Smogon data downloads once a month into SQLite; everything else is bundled.
- **Cost:** $0 to build and distribute. Code signing is optional.

---

## 3. Tech stack

| Layer | Choice |
| --- | --- |
| UI | Angular (latest), standalone components, signals, SCSS |
| App shell | Tauri 2 |
| Database | SQLite via Tauri's official SQL plugin (`tauri-plugin-sql`) |
| Showdown rules and data | `@pkmn/sim` (formats, validator, learnsets), `@pkmn/dex` |
| Damage calc | `@smogon/calc` |
| Usage stats | Smogon's monthly stats (`smogon.com/stats`, "chaos" JSON), or the pkmn project's processed copies at `data.pkmn.cc` |
| Dex and game data | PokéAPI data and sprites, prebuilt into the app at build time (per-game Pokédexes, learnsets, evolutions, encounter locations) |
| Boss data and level caps | Curated JSON per game in the repo (`data/games/<game>/`), compiled from sources like Bulbapedia, with credit |
| Heavy work | Web Workers in the UI, or Rust commands in Tauri for big stats imports |
| Updates | Tauri `updater` plugin from GitHub Releases |
| Team sheet export | Print (WebView2 print dialog / Microsoft Print to PDF), `html-to-image` for PNG, Tauri `clipboard-manager` and `dialog` + `fs` plugins |
| Builds | GitHub Actions with `tauri-action` |

---

## 4. Three modes

Every saved team (or run) has a **mode**. The mode decides what the screens show and what the helper does. The Pokédex, editor, type analysis, damage calc and saved teams are shared by all three.

| | Competitive | Normal run | Nuzlocke |
| --- | --- | --- | --- |
| You pick | A Showdown format (Gen 9 OU, VGC…) | A game (Emerald, Scarlet/Violet…) | A game and a rule set |
| Pokédex shows | Pokémon legal in the format, with tier and usage % | Pokémon you can catch in that game, and where | Only what you've caught in this run |
| Editor shows | Everything: EVs, IVs, Tera, legality | Moves, ability, item, nature, level; EVs/IVs hidden by default | Same as Normal run, plus status (party / box / dead) |
| Helper focus | Usage stats, threats, roles, sets (section 6) | Coverage for upcoming gyms, catch suggestions, evolutions | Best six from your box for the next boss, under the level cap |
| Main data | Showdown + Smogon usage stats | PokéAPI + curated gym lists | PokéAPI + curated boss teams and level caps |
| Ships in | Version 1 | Version 1 | Version 2 |

### 4.1 Competitive mode

Everything in sections 5 and 6: Showdown formats with real legality, full EV/IV editing, damage calcs, and the usage-stats helper (teammate suggestions, threat check, role checklist, set auto-fill).

### 4.2 Normal run mode

For planning a team for a playthrough.

- **Game picker:** the Pokédex and move lists show only what's in that game, with per-game learnsets and version exclusives marked.
- **Where to catch it:** each Pokémon shows its locations and levels in that game (from PokéAPI's encounter data).
- **Simpler editor:** EVs, IVs and tiers are hidden by default; a "Show advanced" toggle brings them back. The move list shows level-up levels and the TMs available in that game.
- **Evolutions:** how and when each member evolves (level, stone, trade, friendship).
- **Gym list:** each game's gyms, Elite Four and champion in order, with their main types (curated data, section 7.2).
- **Helper:**
  - *Gym coverage:* compares your team with each upcoming gym's types, in order. For example: "Nothing on your team is strong against Water, and Misty and Wallace are both Water."
  - *Catch suggestions:* Pokémon available early in the game that fill your team's gaps.
  - *Balance check:* type overlaps, all-physical or all-special teams, and missing HM users in older games.

### 4.3 Nuzlocke mode (version 2)

For tracking a Nuzlocke run and building the best team from what's still alive.

- **New run:** pick the game and the rules. The standard rules are: only the first encounter in each area counts, a Pokémon that faints is dead, and every Pokémon gets a nickname. Optional clauses include dupes clause, shiny clause, species clause and set mode (no switching after a KO).
- **Encounters:** a list of the game's areas in route order. Log the outcome for each: caught, failed, fled, or skipped by a clause. The dupes clause is checked automatically against what you've already caught.
- **Box and graveyard:** caught Pokémon go in the box. When one faints, mark it dead and it moves to the graveyard with where and how it died.
- **Level caps:** the level of each boss's strongest Pokémon, shown as the cap for the next fight ("Next: Roxanne, cap Lv 15").
- **Helper (the big differentiator):**
  - *Boss prep:* takes the living Pokémon in your box and recommends the best six for the next boss, using real damage calcs against the boss's actual team at the level cap. For example: "Bring Lotad and Machop: both 2HKO Nosepass, and nothing on Roxanne's team can OHKO them."
  - *Danger warnings:* for example, "Roxanne's Nosepass has Rock Tomb, which can KO your Wingull at Lv 13."
  - *Encounter tips:* which Pokémon on upcoming routes would best cover the next few bosses.
- **Start small:** begin with 2–3 popular Nuzlocke games (for example Emerald, Platinum and Black 2/White 2) and add more over time.
- **Later:** Soul Link (two linked runs), ROM hacks (section 16.2) and randomizers. Each needs its own data.

### 4.4 How modes appear in the app

- **My teams** groups by mode first, then by format or game.
- **New team** asks for the mode first, then the format or game. Nuzlocke creates a **run**, which has its own screens (Encounters, Box, Graveyard, Bosses) alongside the shared Team and Editor screens.
- **Showdown import** creates a Competitive team. Teams can be copied into another mode, for example a Normal run team into Competitive.

---

## 5. The team builder screens (from the prototype)

These are the screens and features you've already seen in the prototype. They carry over in full.

### My teams
- Saved teams in SQLite, **grouped by format**, newest first.
- Folders, search by team name or Pokémon, rename, duplicate, delete (with confirm).
- Opening a team switches the app to its format.
- **Back up / restore** in Showdown's backup format (`=== [gen9ou] Folder/Name ===`), plus Save As / Open for single `.team` files.

### Team
- Six cards showing sprite, nickname, types, item, ability, nature, level, moves and EVs.
- Editable team name and format.
- **Legality summary** from Showdown's validator ("✓ Legal for Gen 9 OU" or the list of problems), plus a per-card problem count.
- Quick reads: biggest threat, types your moves can't hit, fastest member.
- **Random team** (legal for the format), **Auto-build everyone**, Clear.
- Helper sidebar: the competitive helper (section 6), or the Normal run / Nuzlocke helper (section 4).

### Editor (one Pokémon in depth)
- Switch between team members with sprite tabs; Change Pokémon; Remove.
- Nickname, level, Tera type.
- **Moves:** four slots. The picker lists everything the Pokémon can learn in the format, with type, category, power, accuracy, PP, effect and *how it's learned* (Lv 20 · TM · Egg · Tutor). Filter by type, category or learn method; sort by power, level-up order or name.
- **Ability** with description (hidden ability marked); **nature** with +/− stats; **held item** from a searchable list with descriptions.
- **Stats:** EV sliders and number inputs (252 per stat, 510 total enforced), IV inputs, live final stats with nature arrows. Presets like Fast physical, Bulky special, Physical wall, "0 Atk", "0 Spe (Trick Room)".
- **Auto-build:** fills moves, EVs, nature and item with one click. In Competitive mode it uses common sets from usage data (section 6.2 D).
- Per-Pokémon legality messages.

### Pokédex
- All Pokémon including forms (Mega, regional, Rotom, Gigantamax…), with sprites.
- Filters: format legality, generation, type, forms (base only / forms only / Megas / regional), search by name or number; sort by number, base stat total, speed or name.
- Smogon tier and usage % on each card.

### Analysis
- **Type matchup grid:** every attacking type vs. each member (4×, 2×, ½, ¼, immune), with a weak/resist count per type.
- **Attack coverage:** which types your actual moves hit super-effectively; uncovered types greyed out.
- **Speed order** using final Speed stats.
- **Patch the gaps:** suggested Pokémon for your weak spots. Upgraded with usage data in Competitive mode (section 6.2 A).
- Generation-correct type chart (for example, Gen 5 has no Fairy).

### Damage calc
- Your Pokémon vs. any opponent, **both directions**, with damage %, an HP bar range, KO chance and Showdown's description line.
- Opponent spread presets (typical build, no investment, max HP / Def / SpD) and items.
- Field options: weather, terrain, critical hit, Tera on either side, Reflect / Light Screen; doubles rules for doubles formats.
- "Typical build" for the opponent comes from usage stats.

### Modes, formats and games
- **Mode picker** on every team: Competitive, Normal run or Nuzlocke (section 4).
- **Showdown formats** (Competitive) (Gen 9 OU, Ubers, UU…, Monotype, National Dex, Doubles OU, VGC, BSS, older-gen OU) with real legality from `@pkmn/sim`.
- **Game picker** (Normal run and Nuzlocke, from PokéAPI): pick a specific game (Scarlet/Violet, Legends: Z-A, Sword/Shield…). The Pokédex and move lists show only what's in that game, with per-game learnsets.

### Team sheet
A clean, read-only view of the whole team for sharing, printing and tournaments, styled like an official team sheet.

- **Header:** trainer name, team name, and format/regulation (or game, in Normal run and Nuzlocke).
- **One card per Pokémon:** sprite, name, types, ability, held item, Tera type, level, and its four moves (with type colors).
- **Three layouts, switched with tabs:**
  - **Open team sheet:** what VGC open team sheets show publicly: species, ability, item, Tera type, level and moves. EVs, IVs and nature are left out. This is the default for VGC formats.
  - **Full sheet:** everything, including nature, EVs, IVs and final stats. For your own notes or sharing builds with friends.
  - **Showdown text:** the team as Showdown export text in a monospace box, ready to paste into Showdown.
- **Actions:**
  - **Print / Save as PDF:** prints the sheet with a print-friendly layout (A4/Letter, no app chrome). Windows' built-in "Microsoft Print to PDF" covers saving as PDF.
  - **Save as image:** renders the sheet to a PNG (with a library such as `html-to-image`) and saves it with the Save As dialog, for Discord or social posts.
  - **Copy team sheet** (plain-text version) and **Copy Showdown** to the clipboard.
- **Editable on the sheet:** trainer name, team name and format label; everything else comes from the team.
- **Opens from:** the Team screen ("Team sheet" button), My teams, and right after a Showdown import.
- **Mode-aware:** Nuzlocke sheets can add nicknames, levels and a "fallen" section from the graveyard for end-of-run posts.

### Import / export
- Single team in Showdown format, both ways, with Showdown-exact names.

---

## 6. The competitive helper

The helper appears inside the builder:
- A **helper sidebar** on the Team screen with suggestions, top threats and the role checklist, updating live as you edit.
- **"Common set"** buttons and percentages in the editor.
- Usage-powered **Patch the gaps** on the Analysis screen.
- **Typical opponent sets** in the damage calc.

### 6.1 Data it uses (per format, per month)

From Smogon's usage statistics ("chaos" JSON), for each Pokémon:

| Field | Used for |
| --- | --- |
| Usage % | Ranking threats; filtering out low-use picks |
| Moves, Items, Abilities, Spreads, Tera Types (with %) | Set auto-fill; predicting what opponents run |
| Teammates (how much more often they appear together than chance) | Teammate suggestions |
| Checks and Counters (score, % KOed, % switched out) | Threat check; "who beats this" |
| Viability Ceiling | A rough strength signal from high-rated players |

Use the **higher rating cutoffs** (for example, 1695 for OU) so suggestions reflect good players, not the whole ladder.

Smogon's monthly stats don't give simple win rates, so "performance" means the checks-and-counters data plus your own damage calcs against common sets.

### 6.2 Features

**A. Teammate suggestions.** For each candidate Pokémon in the format, score it against the current team:

```
score = w1 · teammate synergy      (average teammate lift with current members)
      + w2 · threats it answers    (top threats it checks or counters that your team doesn't)
      + w3 · role it fills         (hazards, removal, speed control, pivot… if missing)
      + w4 · type balance          (shared weaknesses it fixes or makes worse)
      + w5 · usage / viability     (small boost for proven picks)
```

Show the top 6 to 10 with a "why" line for each. Make the weights adjustable later (for example, "favor standard picks" vs. "favor creative picks").

**B. Threat check.** Take the format's top 30 to 50 Pokémon by usage. For each one:
1. Build its most common set from usage stats.
2. Run damage calcs both ways against each of your members with `@smogon/calc`.
3. Mark it as a **threat** if no member can switch in safely *and* none can OHKO or 2HKO it, or if Smogon's checks-and-counters list is all Pokémon you don't have.

The output is a ranked list ("Dragapult: 4 of your 6 are 2HKOed by Shadow Ball; none outspeed it"), with "Fix it" suggestions that feed into A.

**C. Role checklist.** Rule-based, from moves and abilities:

| Role | Example signals |
| --- | --- |
| Hazard setter | Stealth Rock, Spikes, Toxic Spikes, Sticky Web |
| Hazard removal | Rapid Spin, Defog, Mortal Spin, Tidy Up, Court Change |
| Pivot | U-turn, Volt Switch, Flip Turn, Parting Shot, Teleport |
| Speed control | Choice Scarf, priority moves, Tailwind, Trick Room, Thunder Wave, Icy Wind |
| Status absorber or cleric | Heal Bell, Natural Cure, Guts, Lum Berry |
| Setup sweeper | Swords Dance, Dragon Dance, Nasty Plot, Quiver Dance… |

The checklist shows what's covered and what's missing. VGC formats use a different list (Fake Out, Protect, redirection, Tailwind / Trick Room).

**D. Set auto-fill.** One click fills the most common moves, item, ability, nature/EV spread and Tera type from usage stats. Show alternatives with their percentages ("Choice Scarf 41% · Life Orb 23% · …"). Run the result through the validator.

**E. Explanations everywhere.** Every number links back to its source (usage month, rating cutoff, calc result) so users can trust it.

---

## 7. Data pipelines

### 7.1 Smogon usage stats (Competitive)

1. **First launch:** ship a recent snapshot for the main formats (Gen 9 OU, Ubers, UU, VGC) so the helper works offline right away.
2. **Monthly check:** on launch (at most once a day), check whether a newer month exists for the formats the user has teams in.
3. **Download:** fetch the chaos JSON for those formats at the chosen cutoff, either straight from `smogon.com/stats` or processed from `data.pkmn.cc`.
4. **Import:** parse and insert into SQLite inside one transaction. Do it in a Rust command or Web Worker so the UI doesn't freeze. Record the month and cutoff in `stats_meta`.
5. **Prune:** keep the latest 2 to 3 months per format so trends ("rising" or "falling") are possible later.

Be a good citizen: Smogon has **no official API**, so download once a month and cache. Never fetch per click, and set a clear `User-Agent` naming the app.

### 7.2 Game data (Normal run and Nuzlocke)

- **From PokéAPI, at build time** (`scripts/build-data.mjs`): per-game Pokédexes, learnsets, evolutions, and encounter locations by area and version. Bundled as JSON in the app.
  - The CSVs are pinned to one PokéAPI commit and cached locally, so a rebuild gives the same output. The generated JSON and sprite sheet are committed, so a fresh clone runs offline.
  - The sprite sheet is built with `sharp` (a build-time devDependency, never shipped): one 96×96 cell per Pokémon in `sprites.png`; each entry in `pokemon.json` has its cell index. Forms without their own sprite reuse the species' default one.
  - Output: `pokemon.json` (1,351 battle-distinct Pokémon and forms; cosmetic forms share a row), `games.json`, `dexes.json`, `evolutions.json`, and `encounters/<version>.json` (one file per game, loaded only when needed). About 8.5 MB in total.
  - Encounter rows are merged per Pokémon, area and method. Condition variants (time, season, Max Raid star rating) become one `conditions` list, and `rate` is the best of them. Area names use PokéAPI's location name, because its area text is sometimes wrong ("Road 101").
  - **Encounter gap:** PokéAPI has no encounter data for Brilliant Diamond/Shining Pearl, Legends: Arceus, Scarlet/Violet or Legends: Z-A (checked at commit `8ad6465`). Those games get their Pokédex but no "where to catch it" until a curated, sourced file fills it in.
  - Per-game learnsets (PokéAPI `pokemon_moves`, 11 MB as CSV) are built into `learnsets/<version-group>.json` (3.5 MB in all) for Normal run; Competitive uses `@pkmn/sim` move pools.
- **Curated, in the repo** (`data/games/<game>/`), for what PokéAPI doesn't have:
  - `bosses.json`: gym leaders, rivals, Elite Four and champion, in story order, with their teams (species, level, moves, item, ability).
  - `level-caps.json`: derived from the bosses (usually the ace's level).
  - `areas.json`: areas in route order for the Nuzlocke encounter list.
- **Sources and credit:** compile from sources like Bulbapedia (Creative Commons BY-NC-SA, fine for a free app with credit; check the current license). Every file records its source URL. Never invent boss data; if something isn't verified, mark it.
- **Updates:** curated data ships with app updates, since it rarely changes. Fixes go out through the normal auto-update.

---

## 8. SQLite schema

```sql
-- user data
CREATE TABLE folders (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE
);
CREATE TABLE teams (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('competitive','normal','nuzlocke')),
  format TEXT,                  -- Showdown format id (competitive)
  game TEXT,                    -- game id (normal / nuzlocke)
  run_id TEXT REFERENCES runs(id) ON DELETE CASCADE,  -- nuzlocke only
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE team_members (
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot BETWEEN 0 AND 5),
  species TEXT NOT NULL, nickname TEXT, level INTEGER NOT NULL DEFAULT 100,
  item TEXT, ability TEXT, nature TEXT, tera_type TEXT,
  moves TEXT NOT NULL,          -- JSON array of 4
  evs TEXT NOT NULL, ivs TEXT NOT NULL,  -- JSON {hp,atk,def,spa,spd,spe}
  PRIMARY KEY (team_id, slot)
);

-- Nuzlocke runs (version 2)
CREATE TABLE runs (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, game TEXT NOT NULL,
  rules TEXT NOT NULL,          -- JSON: {"dupes":true,"shiny":true,"setMode":false,...}
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','won','lost','abandoned')),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE run_pokemon (      -- everything caught in a run
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  species TEXT NOT NULL, nickname TEXT, level INTEGER,
  area TEXT NOT NULL,           -- where it was caught
  status TEXT NOT NULL CHECK (status IN ('party','box','dead','released')),
  died_at TEXT, died_to TEXT,   -- where and how it died, for the graveyard
  set_json TEXT                 -- moves, ability, item, nature
);
CREATE TABLE run_encounters (   -- one row per area
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  area TEXT NOT NULL,
  species TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('caught','failed','fled','skipped','dupe')),
  run_pokemon_id TEXT REFERENCES run_pokemon(id),
  PRIMARY KEY (run_id, area)
);
CREATE TABLE run_bosses (       -- which bosses are beaten
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  boss_id TEXT NOT NULL, beaten_at INTEGER,
  PRIMARY KEY (run_id, boss_id)
);

-- Smogon usage data
CREATE TABLE stats_meta (
  format TEXT, month TEXT, cutoff INTEGER, battles INTEGER, imported_at INTEGER,
  PRIMARY KEY (format, month, cutoff)
);
CREATE TABLE usage (
  format TEXT, month TEXT, cutoff INTEGER, species TEXT,
  usage_pct REAL, raw_count INTEGER, viability_ceiling INTEGER,
  PRIMARY KEY (format, month, cutoff, species)
);
CREATE TABLE usage_detail (      -- moves, items, abilities, spreads, tera types
  format TEXT, month TEXT, cutoff INTEGER, species TEXT,
  kind TEXT CHECK (kind IN ('move','item','ability','spread','tera')),
  value TEXT, pct REAL,
  PRIMARY KEY (format, month, cutoff, species, kind, value)
);
CREATE TABLE usage_teammates (
  format TEXT, month TEXT, cutoff INTEGER, species TEXT, teammate TEXT,
  pct REAL,                     -- share of this Pokémon's teams that have the teammate
  lift REAL,                    -- pct minus the teammate's own usage (more often than chance)
  PRIMARY KEY (format, month, cutoff, species, teammate)
);
CREATE TABLE usage_counters (   -- chaos JSON has no KO / switch split, only Smogon's n, p, d
  format TEXT, month TEXT, cutoff INTEGER, species TEXT, counter TEXT,
  score REAL, pct REAL, dev REAL, matchups INTEGER,  -- score = p - 4·d, as Smogon ranks checks
  PRIMARY KEY (format, month, cutoff, species, counter)
);
CREATE INDEX idx_usage_rank ON usage(format, month, cutoff, usage_pct DESC);
```

Add a `schema_version` table and write migrations from day one, so app updates never break a user's saved teams.

---

## 9. Architecture

```
Desktop app (Tauri)
 ├─ Rust side (src-tauri/)
 │   ├─ SQL plugin (SQLite file in the app data folder)
 │   ├─ stats_import command   → fast JSON → SQLite import
 │   └─ updater, dialog, fs plugins
 └─ Web view: Angular app
     ├─ TeamRepository      → teams, members, folders (SQL)
     ├─ StatsRepository     → usage queries (SQL)
     ├─ StatsUpdateService  → monthly check and download
     ├─ ShowdownService     → @pkmn/sim: formats, validator, move pools
     ├─ CalcService         → @smogon/calc (in a Web Worker for bulk calcs)
     ├─ HelperService       → competitive suggestions, threat check, roles, auto-fill
     ├─ RunHelperService    → gym coverage, catch suggestions (Normal run), boss prep (Nuzlocke)
     ├─ RunRepository       → Nuzlocke runs, encounters, box, graveyard (SQL)
     ├─ GameDataService     → per-game dex, encounters, evolutions, bosses, level caps
     └─ core/ (pure TS)     → stat formulas, type chart, scoring, Showdown text
```

---

## 10. Folder structure

```
skims-pokelab/
├─ src/
│  ├─ app/
│  │  ├─ core/                  # pure TS: models, stats, type chart, scoring, roles, showdown text
│  │  ├─ data/                  # repositories (SQL), stats update service, migrations
│  │  ├─ services/              # showdown, calc, helper
│  │  ├─ workers/               # calc.worker.ts for threat checks
│  │  ├─ pages/
│  │  │  ├─ teams/              # My teams: by mode, format/game, folders, backup
│  │  │  ├─ run/                # Normal run: game overview, gym list, where to catch
│  │  │  ├─ nuzlocke/           # encounters, box, graveyard, bosses (version 2)
│  │  │  ├─ team/               # team view + helper sidebar
│  │  │  ├─ editor/             # one Pokémon in depth
│  │  │  ├─ dex/                # Pokédex picker
│  │  │  ├─ analysis/           # type grid, coverage, speed, patch the gaps
│  │  │  ├─ threats/            # full threat check
│  │  │  ├─ calc/               # damage calc
│  │  │  ├─ sheet/              # team sheet: open / full / Showdown text, print, PNG
│  │  │  ├─ share/              # import / export
│  │  │  └─ settings/           # data updates, rating cutoff, weights
│  │  └─ shared/                # sprite, type chip, stat bars, pickers, "why" tooltip
│  └─ assets/data/              # bundled dex JSON, sprites, starter stats snapshot
├─ data/games/                  # curated per-game data: bosses.json, level-caps.json, areas.json
├─ src-tauri/
│  ├─ src/main.rs, src/stats_import.rs
│  ├─ tauri.conf.json
│  └─ capabilities/default.json
├─ scripts/build-data.mjs       # PokéAPI → bundled JSON + sprite sheet
├─ .github/workflows/release.yml
└─ README.md
```

---

## 11. Milestones

Builder and helpers grow together, so there's something usable at every step. **Version 1 is Competitive + Normal run. Version 2 adds Nuzlocke.**

**Order change (December 2026):** Nuzlocke (milestones 8 and 9) is built before the version 1 release work in milestone 7 (signing, release workflow, update test, README), so the first public release ships all three modes. The milestone 7 items stay open and come straight after.

### Version 1

**1. Foundation**
- [x] Angular + Tauri project; `npx tauri dev` opens the app
- [x] SQLite connected, migrations, `TeamRepository` (migration 1: `folders`, `teams`, `team_members`; `runs` and usage tables come with their milestones)
- [x] Bundled dex data (forms, per-game Pokédexes, encounters, evolutions) and the sprite sheet (`npm run build-data`, output in `src/assets/data/`, credits in `THIRD-PARTY-NOTICES.md`)

**2. Core builder (all modes)**
- [x] My teams (grouped by mode and format/game, folders, search, duplicate, delete); mode picker on New team
  - The Competitive format is a typed Showdown id until the `@pkmn/sim` format picker (milestone 3). The game picker lists playthrough games only (no Japan-only releases, Colosseum/XD, DLC entries or Champions). Opening a team waits for the Team screen.
- [x] Team screen with six cards; Pokédex with filters
  - Members store Showdown names. `build-data.mjs` matches every PokéAPI entry to `@pkmn/sim`'s Pokédex (by id, base form, then identical stats and types) and stores it as `showdown` in `pokemon.json`. 17 entries Showdown doesn't list (Minior colors, Koraidon/Miraidon ride modes, Power Construct Zygarde) have no Showdown name and can't be picked.
  - The picker filters by search, type, generation and form kind, and sorts by number, total, Speed or name. Normal run teams see their game's Pokédex plus that region's regional forms; other per-game forms (Rotom appliances) wait for per-game form data. Format legality, tier and usage come with milestones 3 and 4.
- [x] Editor: moves picker, ability, nature, item, EVs/IVs with limits and presets, live stats; advanced fields hidden outside Competitive
  - Move pools, abilities and items come from `@pkmn/sim`, lazy-loaded by `ShowdownService` (its own chunk, so the app still opens fast). The generation comes from the format (`gen9ou`) or the run's game. Normal run teams use Showdown's learnsets for that generation, which list how each move is learned but not which game of the generation; transfer-only moves and per-game TM lists wait for milestone 3.
  - Stat formulas, natures, EV/IV limits (252 per stat, 510 total) and presets live in `core/stats.ts` with tests against known numbers. Tera type shows only for Gen 9 Competitive teams. Mistyped items are refused with a message instead of saved.
- [x] Showdown import/export (single team, paste and copy)
  - `core/showdown-text.ts` reads and writes Showdown's text itself, so the 6.6 MB `@pkmn/sim` isn't needed to export; tests check it against `@pkmn/sim`'s own `Teams.import`/`export`. Import is on My teams and always makes a Competitive team (section 4.4). Names are checked against the format's generation and the bundled Pokédex; anything unknown is left out and listed. Gender, shiny, happiness, Poké Ball and Gigantamax aren't stored yet and are reported as left out.
- [x] Backup/restore and single `.team` files
  - One backup file in Showdown's format (`=== [gen9ou] Folder/Name ===`), written and read by `core/backup.ts`. Normal run teams use the tag `[gen3-normal-emerald]`: Showdown format ids never contain a hyphen, so it can't clash with a real format, and Showdown still imports the file. A `.team` file is the same format with one team, so it keeps its mode and game.
  - **Back up** and **Open file** are on My teams; **Save as file** is on the Team screen. Opening a file always adds new teams (missing folders are created), so nothing saved is overwritten. Names are checked the same way as Showdown import, and anything left out is listed.
  - Uses the Tauri `dialog` and `fs` plugins (2.9 / 2.8, `rust-version` raised to 1.94). Capabilities allow only the open and save dialogs and text reads and writes; the dialog adds just the picked file to the fs scope. In a plain browser (`npm start`) `FileService` falls back to a download and a file input.
- [x] Team sheet view: open / full / Showdown text layouts, print to PDF, save as PNG, copy buttons
  - Route `team/:id/sheet`, opened from the Team screen, each row on My teams, and straight after a clean Showdown import. VGC formats start on the open sheet, everything else on the full sheet. `core/sheet.ts` decides what each layout shows (tested): the open sheet never shows nature, EVs or IVs, and a playthrough's full sheet shows nature but not EVs/IVs.
  - Trainer name and format label are kept in `localStorage` on this computer (no schema change, not in backups). Team name edits save to the team.
  - Print uses `window.print()` with an `@media print` stylesheet that hides the app chrome. Save as image uses `html-to-image` (PNG at 2x) and `FileService`, which now also writes binary files (`fs:allow-write-file`). Copy buttons use the browser clipboard, so the `clipboard-manager` plugin isn't needed.

**3. Competitive: formats and analysis**
- [x] `@pkmn/sim`: format picker, Showdown move pools, legality on the Team and Editor screens
  - `app-format-select` lists every format you build a team for (random battles left out), grouped by generation from the format's mod, on New team, Import and the Team screen. A saved id Showdown no longer has (like `gen9vgc2025regh` after Reg I) stays selectable, marked "not in Showdown", and the Team screen says legality can't be checked until another format is picked.
  - Legality comes from Showdown's `TeamValidator` after every edit. The Team screen shows "✓ Legal for …" or every problem, plus a count on each card; the Editor shows that Pokémon's problems. `core/legality.ts` (tested) matches each message to the Pokémon it names.
  - Competitive move pools add moves from older games that the format's validator accepts (`checkCanLearn`), labelled "Older game" (Gen 9 National Dex Garchomp: 30; Gen 9 OU: none, since those moves can't transfer).
  - The Pokédex picker has a **Legal in this format** checkbox (on by default in Competitive) using `legalSpecies`: the validator's species check plus the format's tier list for Gigantamax, Totem and cosplay forms it lets through. Gen 9 OU: 798 of 1,334; Gen 9 National Dex: 1,148. About 10-50 ms for the whole dex.
- [x] Analysis: type matchup grid, attack coverage, speed order
  - Route `team/:id/analysis`, linked from the Team screen, for every mode. The type chart is built from `@pkmn/sim`'s type data for the team's generation (`chartFromShowdown`), so Gen 1's 15 types and quirks, pre-Fairy charts and Steel's old resistances come out right without a hand-typed table. `core/analysis.ts` holds the maths, tested against Showdown's chart.
  - The matchup grid counts abilities that change type damage (Levitate, Flash Fire, Thick Fat, the absorb abilities; Lightning Rod and Storm Drain only from Gen 5; no abilities before Gen 3) and marks types three or more members are weak to. Coverage counts damaging moves only; Speed order uses final Speed before items and boosts.
  - Not yet: Tera types, and moves with special type rules (Freeze-Dry, Flying Press, Scrappy).
  - Tools → **Type chart** (`/types`, standalone, no team needed): one generation's full chart from Showdown's data (so Gen 1 and Steel before Gen 6 come out right), notes on how to read it, a dual-type chart (one attacking type against every type pair; clicking a cell lists everything that hits that pair, 4× to 0), and a single type explorer (attacks effectively, resisted, cannot hit; weak to, resists, immune to). Logic in `core/type-explorer.ts` (tested).
  - Tools → **Coverage calc** (`/coverage`, standalone): pick attacking move types (or load a saved team's damaging moves) for any generation. Shows how many of all 171 single and dual typings they hit super effectively, neutrally, resisted or not at all; the best hit on each single type and which move type gets it; the type pairs that resist you; the **best type to add** (ranked by typings it gets past, then new super-effective hits); and the **real Pokémon that wall the set**, strongest first, counting blocking abilities (Levitate, Flash Fire, Earth Eater, Wonder Guard) and each Pokémon's generation (regional forms dated by region). Logic in `core/coverage.ts` (tested).
- [x] Random team, Auto-build (simple rules version, like the prototype)
  - `core/auto-build.ts` (tested, weights in `BUILD_WEIGHTS`): the attacking side comes from base Atk vs SpA; it picks the strongest STAB moves, then the moves that add the most super-effective coverage, skipping status, charge/recharge/self-KO and awkward moves (Focus Punch, Fake Out...). Fast Pokémon (base Spe 80+) get 252 attack / 252 Spe / Jolly or Timid / Life Orb; slower ones 252 HP / 252 attack / Adamant or Modest / Leftovers. Gen 1-2 get no nature and max EVs. A form that only exists holding an item (Ogerpon-Cornerstone, Zacian-Crowned, Giratina-Origin) always gets that item, from Showdown's `requiredItems`, in every mode.
  - Normal run: only level-up moves reached by the member's level, plus a nature; EVs and item are left alone.
  - Team screen: **Random team**, **Auto-build everyone**, **Clear** (each confirms before replacing a filled team). Editor: **Auto-build** for one member. Random team picks six different species: in Competitive, those the format's validator allows (fully evolved first) and swaps out any set the validator rejects; in Normal run, the game's Pokédex without legendaries or mythicals.
  - Not yet: status moves, roles and smarter items (milestone 4 uses usage data); a rejected random pick is swapped rather than given another ability (Garchomp's Sand Veil in OU).

**4. Competitive: usage data + first helper features**
- [x] Import Smogon chaos JSON into SQLite; Pokémon usage panel
  - Confirmed in the desktop app: migration 2 applied and the launch check saved 2026-11 stats for `gen9nationaldexdoublesubers` (cutoff 1630, 339 battles, 194 Pokémon).
  - Migration 2 adds the usage tables (section 8, with the teammate and counter columns as built). `core/usage.ts` (tested) reads chaos JSON, keeps the top entries per Pokémon (`USAGE_LIMITS`: 20 moves, 10 items, 20 teammates ranked by lift, 20 counters with 20+ matchups...) and writes one `BEGIN IMMEDIATE … COMMIT` statement that replaces the month and keeps the newest 3. Gen 9 OU 1695 (8.6 MB): 292 Pokémon, ~23,000 rows, parsed in 0.26 s in `workers/stats.worker.ts`, saved in under 0.1 s. Repository tests run the real migrations and SQL on Node's built-in SQLite.
  - Download: `tauri-plugin-http` (Smogon sends no CORS header), allowed only for `https://www.smogon.com/stats/*`, with `User-Agent: SkimsPokeLab/0.1 (+GitHub URL)`. `StatsUpdateService` runs on launch, at most once a day, for formats the user has Competitive teams in; a month already saved is never fetched again; cutoff is the second-highest Smogon offers (1695 for OU, 1630 for most).
  - Editor usage panel (Competitive with a format): usage %, team count (flagged under 500), top moves, items, abilities, Tera types, spreads, teammates with lift, checks and counters, and the source line (format, month, cutoff, battles).
  - Editor item picker (all modes), grouped like Showdown's: items made for this Pokémon (its Mega Stone, Light Ball; a form that needs an item gets only that), common on it from usage stats with %, a fixed Popular list (`POPULAR_ITEMS`), then all items. Items with no battle use (Poké Balls, evolution items, fossils, sweets, TRs) are left out; National Dex formats also list older games' items. Rules in `core/items.ts` (tested). No item icons: there's no item sprite sheet to use.
  - Not yet: the bundled first-launch snapshot (7.1 step 1) and Settings for cutoff and minimum sample.
- [x] **Set auto-fill** from usage, plus Auto-build using common sets (6.2 D)
  - Auto-build (Editor, Auto-build everyone, Random team) in a Competitive format with usage stats fills the most common moves (top 4), item, ability, nature/EV spread (Smogon's "Other" bucket skipped) and Tera type; a form that needs an item keeps it. Pokémon on fewer than 500 teams, or missing from the stats, fall back to the simple rules. `core/common-set.ts` (tested); `ShowdownService.usageNames` turns Smogon ids into names, older games' items included.
  - The Editor says where each set came from ("most common set from Smogon usage stats: gen9ou, 2026-11, 1695+ rating" or "simple rules"). Alternatives with percentages are the usage panel's lists; the Editor's legality check validates the result. With real Gen 9 OU data, Great Tusk, Gholdengo and Kingambit came out with 0 validator problems.
  - Not yet: picking an alternative straight from the usage panel, and checking that the top 4 moves don't overlap (two moves that do the same job).
- [x] Usage % and tier on Pokédex cards
  - In a Competitive format the Pokédex picker (Team screen and Editor) shows each Pokémon's Smogon tier and its usage % from the newest saved month, with a **Sort by usage** option and the source line. The tier list follows the format (`tierField`, tested): Singles, Doubles or National Dex tiers; none for VGC and Battle Stadium. Tiers come from `@pkmn/sim`, so they can lag behind Smogon's monthly tier shifts until the package is updated (Roaring Moon shows Uber while November OU stats list it at 25%).
- [x] Role checklist (6.2 C)
  - On the Analysis screen for Competitive teams (it moves into the helper sidebar in milestone 5). Singles list: hazard setter, hazard removal, pivot, speed control (Choice Scarf, damaging priority moves, Tailwind, Trick Room, Thunder Wave, Icy Wind...), status absorber or cleric, setup sweeper. Doubles formats (from the format's game type) use Fake Out, Protect, redirection and speed control. Each covered role names the member and the move, ability or item behind it; a role nobody covers is shown in neutral grey with what would count, since a team built around one plan can skip jobs on purpose. Rules are one config list per checklist in `core/roles.ts` (tested).

**5. Competitive: helper sidebar, calc and threats**
- [x] Teammate suggestions with scoring and "why" lines (6.2 A); usage-powered Patch the gaps
  - Team screen sidebar (Competitive teams with a format): the top 8 Pokémon from the format's newest saved month, scored by `suggestTeammates` in `core/suggest.ts` (tested, every weight in `SUGGEST_WEIGHTS`). Score parts: teammate lift with each member (either way round, averaged over the team), top-30 threats nobody on the team counters that it checks (from Smogon's checks and counters until the damage-calc threat check lands), missing roles it fills (moves on 30%+ of its sets, or its top ability or item), shared weaknesses it resists minus ones it adds to, and usage %. Each suggestion lists its reasons with the numbers ("Often paired with Gholdengo (+18.06)", "Fills Hazard setter (Stealth Rock on 82% of sets)") and the sidebar shows the source (format, month, cutoff, battles). **Add** puts it in the first empty slot with its most common set; it recomputes after every change and after a new month is imported.
  - Pokémon on fewer than 500 teams or under 1% usage are left out: in real Gen 9 OU data, Ursaring (0.02%) and Swampert (0.16%) topped the list on teammate lift that came from a handful of players.
  - A Pokémon isn't credited for checking its own mirror, and long "Checks" lists name 4 and count the rest. The launch stats check now keeps one daily timer per format, so a team made in a new format gets its stats on the next launch instead of the next day.
  - Analysis → **Patch the gaps** (Competitive with stats): under the type matchups, for each type 3+ members are weak to, the 3 most used Pokémon in the format that resist it or are immune (counting their top ability, so Levitate counts). `HelperService` loads a format's month once and caches it until the next import.
- [x] "Complete my team" button
- [x] Swap suggestions on the Team page: for each member, the best pick for the rest of the team when it beats that member by at least `minSwapGain`; shows both scores, weaknesses fixed or added, 4x weaknesses and roles gained or lost, and **Swap** (with a confirm) puts in its most common set. One card per incoming Pokemon, up to 3. Competitive only for now
  - In the helper sidebar when the team has empty slots. `completeTeam` in `core/suggest.ts` (tested) fills them one at a time: the top suggestion joins with its most common moves, ability and item, then the rest are scored again, so later picks fit the team as it now stands (adding Corviknight makes Fire a shared weakness, so a Fire resist moves up). Each pick gets its most common set from Auto-build, all saved in one change, and a note names what was added. Real Gen 9 OU: Kingambit, Gholdengo and Iron Valiant got Glimmora, Umbreon and Landorus-Therian, with no validator problems on the new sets.
- [x] Damage calc screen with typical opponent sets
  - Route `team/:id/calc`, linked from the Team screen, for every mode. `@smogon/calc` 0.12 (MIT) is lazy-loaded by `CalcService` the first time the screen opens, so the app's first load is unchanged (278 kB). `core/calc.ts` (tested against Showdown's numbers) takes the library as an argument, builds both Pokémon and the field, and turns results into rows: damage % (floored like Showdown's own line), KO chance and Showdown's description. Status moves and immunities get a plain row instead of a KO line.
  - Your side: any team member with its saved set, Tera (Gen 9, when a Tera type is set), Reflect and Light Screen. Opponent: any Pokémon from the Pokédex picker, starting as its typical build (most common usage set through Auto-build, or the simple rules when there are no stats), with spread presets (Typical build, No investment, 252 HP / 252 Def, 252 HP / 252 SpD; Gen 3+), level, ability, item (the Editor's item picker), Tera and screens. Field: weather, terrain, critical hits; doubles formats use doubles rules (spread moves 0.75x) automatically. Both directions are shown with final Speed and who moves first.
  - Not yet: editing the opponent's moves, stat boosts, status conditions, hazards and other field effects (Tailwind, Helping Hand, Ruin abilities).
- [x] Calc Web Worker; threat check against the top 30–50 (6.2 B) with "Fix it" links
  - Threats screen (`team/:id/threats`, Competitive, linked from the Team screen). The format's 40 most used Pokémon (500+ teams, not on your team) each get their most common set, then `threatCheck` in `core/threats.ts` (tested, rules in `THREAT_RULES`) calcs every move both ways against every member in `workers/calc.worker.ts`, which imports `@smogon/calc` itself. Real Gen 9 OU, 40 threats against 3 members: about a third of a second.
  - A member is a safe switch-in when the threat's strongest move does at most 50% (max roll), and answers it with a guaranteed 2HKO (min roll at least 50%). A threat has no safe switch-in and no 2HKO; Smogon's checks and counters list with none of your team also flags it, unless the calcs show both a safe switch-in and a 2HKO (Smogon's list at a high cutoff often misses answers for less used Pokémon). Each row gives its reasons with numbers ("3 of your 3 take over 50% from it (worst: Earthquake does 81.2–95.8% to Gholdengo)", "None of yours outspeed it"). Threats come first; answered ones are folded below.
  - **Calc** opens the damage calc with that opponent already picked (`?opponent=`). **Fix it** lists Smogon's top 3 checks for it that aren't on the team, each with **Add** (first empty slot, common set), then checks again.
  - Not yet: boosts, weather, Tera and hazards in the check; a threat's alternative sets; feeding calc results into teammate suggestions (they still use Smogon's checks and counters).

**6. Normal run mode**
- [x] Game picker; Pokédex and move lists filtered to the game; version exclusives marked
  - Done: game picker and game-filtered Pokédex (milestone 2). Per-game move lists: `build-data.mjs` writes `learnsets/<version-group>.json` for all 27 PokéAPI version groups (3.5 MB, Scarlet/Violet and Legends: Z-A included), move names stored once per file and referred to by index. Normal run teams load only their game's file; the Editor's move list and Auto-build use it, with the game's own labels ("Lv 6", "TM09", "HM01", "Tutor", "Egg"), and say so ("Moves as learned in Emerald"). A Pokémon missing from that game's data falls back to Showdown's moves for the generation, with a note. Every PokéAPI move name matches a Showdown move.
  - Version exclusives: the Pokédex picker marks each evolution family one version of a pair has and the other doesn't ("Only in Ruby", or in red "Sapphire only" when you'd need to trade). Families come from `evolutions.json`, so the whole Seedot line is marked. `core/encounters.ts` (tested); nothing is marked when either version lacks encounter data. Real data gives the known lists for Ruby/Sapphire, Red/Blue, Sword/Shield and Black/White; PokéAPI's X/Y encounters are incomplete, so X/Y shows only some of its exclusives.
- [x] "Where to catch it" from encounter data; evolution info
  - Done: "Where to catch it" panel in the Editor (Normal run with a game): area, method, levels, chance and conditions from PokéAPI, lowest level first. A Pokémon not found in the wild points at the nearest earlier stage that is ("Catch Treecko and evolve it"). Sword/Shield include their DLC areas (PokéAPI keeps Isle of Armor and Crown Tundra as versions of their own; `dlcVersions` in `core/team-list.ts`), for exclusives too. Conditions use PokéAPI's English text ("Start a max raid with a difficulty of 4 stars."), stored in `games.json`. Games without encounter data (Scarlet/Violet, Legends games, BDSP) say so.
  - Done: "How it evolves" under it: every evolution still ahead in that game ("Charmeleon into Charizard: Level 36"), from PokéAPI's per-game evolution rows (`core/evolutions.ts`). Each method holds from the game it was added in until a newer game changes it (Magnezone: Mt. Coronet in Platinum, Thunder Stone in Sword). Regional forms only follow their own rows (Galarian Meowth into Perrserker), and inside its region a regional evolution replaces the usual one (Pikachu into Alolan Raichu in Sun). Works for games without encounter data too. Personality-based splits (Wurmple) and cosmetic forms (Burmy cloaks) are noted, not worked out.
- [x] Curated gym/boss lists for the first few games (`data/games/`)
  - Done: `data/games/<version group>/bosses.json` for Emerald, Platinum and Black 2/White 2: the 8 gyms (city, badge, type), Elite Four and champion in story order, each with the level of their strongest Pokémon (first battle only, ready for Nuzlocke level caps). Full boss teams wait for version 2. The files are copied into the app as `assets/games/` and loaded by `GameDataService.getBosses`. Every file is checked by a test (`core/bosses.ts`): https sources, real types, levels 1–100, gyms before Elite Four before champion, and 8 gyms. The Team screen of a Normal run shows the list in a sidebar; other games say there's no list yet.
  - Source: Bulbapedia blocks automated fetches (403), so these were taken from Pokémon Database's per-game gym pages (`pokemondb.net/<game>/gymleaders-elitefour`), recorded in each file. Credit Pokémon Database alongside Bulbapedia in the About screen.
- [x] Helper: gym coverage, catch suggestions, balance check
  - Done: the Normal run sidebar on the Team screen (`RunService.helper`, logic in `core/run-helper.ts`, tested, rules in `RUN_HELPER_RULES`). For games with a gym list:
  - *Gym coverage:* each gym card says who is strong against its type (by damaging move, or by the member's own types while no moves are picked: "Wingull (Water Gun)", "Geodude (Ground type)") and who is weak to it. Gyms nothing handles are listed at the top ("Nothing on your team is strong against Water (Juan and Wallace)") and marked red; gyms most of the team is weak to are marked amber. Checked against each gym's type specialty, not its actual team (that comes with Nuzlocke boss teams); mixed champions are skipped.
  - *Catch suggestions:* up to 5 wild Pokémon from the game's encounter data whose types beat those gap gyms, one per evolution family, none from families already on the team, and only if catchable at or below that gym's strongest level. Ranked by gyms helped, then lowest wild level ("Wild from Lv 3 at Route 102"). Only plain catches count: in-game trades and encounters that need a swarm, the Poké Radar, a GBA game in slot 2 or a story flag are skipped (time of day and season are fine). PokéAPI has no route order, so the lowest wild level stands in for "early"; switch to `areas.json` once it exists.
  - *Balance check:* types two or more members are weak to, an all-Physical or all-Special team (once 3+ members have attacking moves; Gen 1–3 categories follow the type, from Showdown's data), and HMs in that game nobody on the team can learn (from the game's learnsets).
  - Not yet: an **Add** button on catch suggestions, marking gyms as beaten (Nuzlocke tracks that), checking dual-type gym Pokémon.

**7. Ship version 1**
- [ ] Monthly stats update flow; Settings (rating cutoff, helper weights, data updates)
  - Done: Settings screen (`/settings`, linked at the bottom of the My teams rail). Settings are kept in localStorage (`SettingsService`, no migration), read through `readSettings` in `core/settings.ts` (tested), which falls back to the defaults for anything missing or out of range. Defaults come from `USAGE_LIMITS` and `SUGGEST_WEIGHTS`, so each still lives in one place.
    - **Rating cutoff:** second-highest (default), highest, or every battle (cutoff 0). Changing it clears the daily checks, so the next launch downloads the month at the new cutoff; saving a month now replaces it at any cutoff, so the old one can't keep winning. The app still never downloads on a click.
    - **Minimum teams** (default 500): used by teammate suggestions, Patch the gaps, the threat check, set auto-fill and the usage panel's "Small sample" flag.
    - **Teammate suggestion weights:** synergy, threats, roles, types and usage, 0 to 3, with a reset.
    - **Data updates:** each Competitive format's saved month, cutoff, battles and last check, plus **Check again next launch**.
  - Still to do: the bundled first-launch snapshot (7.1 step 1). The monthly check, download, import and prune (steps 2 to 5) were done in milestone 4.
- [ ] Icons, signing key, release workflow and `UpdateService` (section 13)
- [ ] Test an update from v1.0.0 to v1.0.1 on Windows 10 and Windows 11
- [ ] README with screenshots and a demo video
- [ ] Credits, Smogon permission, Bulbapedia attribution (see section 14)

### Version 2

**8. Nuzlocke tracker**
- [ ] Migration 2: `runs`, `run_pokemon`, `run_encounters`, `run_bosses` and a `run_id` column on `teams` (added, nothing dropped or rewritten); `RunRepository` with a SQL version and an in-memory mock, tested
  - A run owns one Nuzlocke-mode **party team** (`teams.run_id`). Moving a Pokémon into the party adds it to that team as a member; boxing it or marking it dead removes it. So the shared Team, Editor, Analysis and Damage calc screens work on a run unchanged. `run_pokemon` stays the record of every catch (nickname, species, where it was caught, status, where and how it died).
- [ ] Nuzlocke rules in `core/nuzlocke.ts` (tested): first encounter per area only; dupes clause by evolution family (from `evolutions.json`); shiny clause; species clause; dead Pokémon can't join the party; the level cap is the ace level of the next boss not yet beaten
- [ ] Area order: `data/games/<game>/areas.json` for Emerald, Platinum and Black 2/White 2, in story order, with source URLs (Pokémon Database walkthroughs; Bulbapedia refuses automated fetches). Areas are matched to PokéAPI encounter areas by name and checked by a test. Games without a file fall back to PokéAPI's area order, labelled "not in story order", and any game can add custom areas (gifts, static encounters)
- [ ] **Nuzlocke** in the app bar opens the runs list; **New run** picks the game, name and rules (Nuzlocke enabled in New team)
- [ ] Run screen with tabs:
  - **Encounters:** the game's areas in order; for each, pick what you found (from what's catchable there, with method and levels) and log caught, failed, fled or skipped. The dupes and species clauses mark blocked Pokémon before you pick, and say why
  - **Box:** party (up to 6) and box; move between them, nickname, and mark one as fainted (where and to what)
  - **Graveyard:** the fallen, with where they were caught, where they died and what killed them
  - **Bosses:** the game's bosses in story order with level caps ("Next: Roxanne, cap Lv 15"); mark them as beaten, and the cap moves on
- [ ] Run status (active, won, lost, abandoned) and the Team sheet's "fallen" section (section 5)

**9. Nuzlocke helper**
- [ ] Curated boss teams for Emerald, Platinum and Black 2/White 2: species, levels, and moves, items and abilities where a source lists them, added to each `bosses.json` with its source. Anything not verified is marked unverified, never guessed; tests check real species and moves, and levels 1 to 100
- [ ] Boss prep: the best six living Pokémon for the next boss at the level cap, using `@smogon/calc` in `calc.worker.ts` against the boss's real team. Each pick shows its numbers ("2HKOs Nosepass; nothing on Roxanne's team OHKOs it"), with the weights in one config object in `core/`
- [ ] Danger warnings ("Nosepass's Rock Tomb can KO your Wingull at Lv 13") and encounter tips (which Pokémon on the next areas best cover the next bosses)

**10. Later**
- [ ] More Nuzlocke games
- [ ] macOS and Linux (section 15)
- [ ] Stretch goals (section 16): Platinum Together support, ROM hacks, group runs, Soul Link, save file import

---

## 12. Distribution and cost

| Item | Cost | Notes |
| --- | --- | --- |
| Hosting the downloads | Free | GitHub Releases on a public repo |
| Auto-updates | Free | Tauri updater reads `latest.json` from GitHub Releases |
| Windows builds | Free | GitHub Actions on public repos |
| Windows code signing | Optional (paid certificate) | Unsigned apps show a SmartScreen warning ("More info → Run anyway") |

For a portfolio project, shipping unsigned is normal. Explain the first-launch warning in the README.

---

## 13. Auto-updates

People download the app once; after that it updates itself. There are two kinds of updates:

| Kind | What changes | How it arrives |
| --- | --- | --- |
| **App updates** | New features, bug fixes, newer `@pkmn/sim` / `@smogon/calc` | Tauri updater plugin + GitHub Releases |
| **Data updates** | Monthly Smogon usage stats | The app downloads them into SQLite itself (section 7); no new version needed |

### 13.1 One-time setup

1. **Add the plugin**
   ```bash
   npm run tauri add updater
   npm install @tauri-apps/plugin-updater @tauri-apps/plugin-process
   ```
2. **Generate the update signing key** (free; separate from Windows code signing; required, since Tauri can't turn it off)
   ```bash
   npm run tauri signer generate -- -w ~/.tauri/skims-pokelab.key
   ```
   - Back up the private key (`skims-pokelab.key`) somewhere safe, like a password manager. **If it's lost, existing installs can never be updated again.**
   - Never commit it to the repo.
3. **Add GitHub secrets** (repo → Settings → Secrets and variables → Actions):
   - `TAURI_SIGNING_PRIVATE_KEY`: the contents of the private key file
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the password, if you set one
4. **Configure `src-tauri/tauri.conf.json`**
   ```json
   {
     "productName": "Skim's PokeLab",
     "identifier": "dev.skimmilkexe.pokelab",
     "version": "1.0.0",
     "bundle": { "createUpdaterArtifacts": true, "targets": ["nsis"] },
     "plugins": {
       "updater": {
         "pubkey": "PASTE THE PUBLIC KEY CONTENTS HERE (not a file path)",
         "endpoints": [
           "https://github.com/YOUR-USER/skims-pokelab/releases/latest/download/latest.json"
         ],
         "windows": { "installMode": "passive" }
       }
     }
   }
   ```
5. **Allow the plugins** in `src-tauri/capabilities/default.json`: add `"updater:default"` and `"process:allow-restart"` to `permissions`.

### 13.2 Release workflow (`.github/workflows/release.yml`)

Runs when you push a tag like `v1.2.0`. It builds the Windows installer, signs the update files, uploads everything to a GitHub Release, and generates `latest.json`.

```yaml
name: Release
on:
  push:
    tags: ['v*']

jobs:
  build:
    permissions:
      contents: write
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: lts/*, cache: npm }
      - uses: dtolnay/rust-toolchain@stable
      - run: npm ci
      - uses: tauri-apps/tauri-action@v0
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
          TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
        with:
          tagName: v__VERSION__
          releaseName: "Skim's PokeLab v__VERSION__"
          releaseBody: 'See the changelog below.'
          releaseDraft: true
          prerelease: false
```

The release is created as a **draft**, so you can check it and write notes before publishing. Updates only reach users once you click **Publish**, because `releases/latest` ignores drafts.

Check Tauri's docs for the current version of this workflow before copying it; action versions change over time.

### 13.3 Checking for updates in the app (`UpdateService`)

```ts
import { Injectable, signal } from '@angular/core';
import { check, Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

@Injectable({ providedIn: 'root' })
export class UpdateService {
  available = signal<Update | null>(null);
  progress = signal<number | null>(null);   // 0–100 while downloading

  /** Call on startup (and from a "Check for updates" menu item). Never throws. */
  async checkForUpdate(): Promise<void> {
    try {
      this.available.set(await check());
    } catch {
      // offline or GitHub unreachable: ignore and try again next launch
    }
  }

  /** Call after the user clicks "Update now". */
  async install(): Promise<void> {
    const update = this.available();
    if (!update) return;
    let total = 0, done = 0;
    await update.downloadAndInstall(e => {
      if (e.event === 'Started') total = e.data.contentLength ?? 0;
      if (e.event === 'Progress') {
        done += e.data.chunkLength;
        this.progress.set(total ? Math.round(done / total * 100) : null);
      }
    });
    await relaunch();
  }
}
```

**UX rules:**
- Check quietly on launch; if there's an update, show a small banner: "Version 1.3.0 is available. Update now / Later", with the release notes (`update.body`).
- **Never update automatically mid-session.** On Windows the app closes while the installer runs. Save all teams to SQLite before calling `install()`.
- Add **Help → Check for updates** and a "Check automatically" toggle in Settings.

### 13.4 Releasing a new version

1. Bump the version in `src-tauri/tauri.conf.json` (and `package.json`), following SemVer: `1.2.0 → 1.2.1` for fixes, `1.3.0` for features.
2. Commit, then `git tag v1.3.0 && git push --tags`.
3. Wait for the workflow, check the draft release, add notes, and click **Publish**.
4. Everyone's app offers the update the next time they open it.

### 13.5 Platform notes

- **Installer:** build the **NSIS** setup `.exe` (`"targets": ["nsis"]`). It installs per user by default, so no admin prompt, and the updater uses the same installer.
- **Updates:** `installMode: "passive"` shows a small progress window with no clicks needed; the app exits during install.
- **WebView2:** Windows 10 and 11 already include it. Tauri's installer can download it if it's missing, so leave the default WebView2 install mode.
- **Data location:** the SQLite database lives in the app data folder (`%APPDATA%\<app identifier>\`), so uninstalling and reinstalling keeps users' teams.
- **Database safety:** each release runs any new SQLite migrations on first launch (section 8). Never ship a migration that deletes user tables, and test upgrades from the previous version before publishing.

---

## 14. Things to watch

- **Smogon permission:** sets generated from usage stats are fine to use. Smogon's *written analysis sets* are copyrighted by Smogon and its contributors and need their permission. Build on usage stats first, ask Smogon (their forums have a programming section) before adding analysis sets, and credit Smogon in the app.
- **No official Smogon API:** cache monthly; expect the data layout to change sometimes; keep the importer isolated so it's easy to fix.
- **Small sample sizes:** low-usage Pokémon and niche formats give noisy numbers. Hide or flag suggestions under a minimum battle count.
- **Name mapping:** Showdown, Smogon stats and PokéAPI name forms differently. Keep one mapping table in `core/`.
- **Rust toolchain:** Tauri needs Rust plus the Microsoft C++ Build Tools on Windows; follow Tauri's Windows prerequisites.
- **Stay portable:** avoid Windows-only code (hard-coded `C:\` paths, Windows-only Rust crates) so macOS and Linux can be added later without rewrites. Use Tauri's path APIs for file locations.
- **Curated game data:** boss teams and level caps differ between versions (for example Emerald vs. Ruby/Sapphire). Store them per game, record the source for every file, and never guess. Wrong boss data would ruin a Nuzlocke run.
- **Bulbapedia license:** Creative Commons BY-NC-SA. Fine for a free app with attribution; check the current terms, and credit it in the About screen.
- **Scope:** three modes is a lot. Competitive and Normal run were finished first; Nuzlocke was then pulled ahead of the release work (section 11) so the first release has all three modes. Build it in small steps that each leave the app working.
- **Credits:** PokéAPI, Pokémon Showdown (`@pkmn`, MIT), `@smogon/calc`, Smogon usage statistics, Bulbapedia and Pokémon Database (curated game data). Include the standard notice that Pokémon is a trademark of Nintendo, Game Freak and The Pokémon Company, and keep it non-commercial.

---

## 15. Later: macOS and Linux

Version 1 is Windows-only to keep building, testing and releasing simple. When you're ready for more platforms:

- **Release workflow:** turn the single job into a matrix (`windows-latest`, `macos-latest` for Apple Silicon and Intel, `ubuntu-22.04`), and install Tauri's Linux packages on Ubuntu. Tauri's GitHub Actions guide has the current version.
- **Bundle targets:** add `dmg`/`app` for macOS and `appimage` for Linux. Tauri's updater docs only cover AppImage on Linux, so recommend that download.
- **Signing:** macOS signing and notarization need the Apple Developer Program ($99/year). Unsigned Mac apps open after right-click → Open.
- **Testing:** the UI runs in WebKit on macOS and WebKitGTK on Linux instead of WebView2, so check CSS and layout on each.
- **Update test:** repeat the v1.0.0 → v1.0.1 update test on every new platform.

---

## 16. Stretch goals

Ideas worth building once versions 1 and 2 are done. None of these block a release.

### 16.1 Platinum Together support

[Platinum Together](https://platinumtogether.com/) is a free fan project (open beta, Windows) that turns Pokémon Platinum into a shared Sinnoh for up to four trainers. Players need their own copy of Platinum. It's a natural fit: same platform (Windows), Platinum is already one of the first planned games, and Skim's PokeLab would be a companion tool, not part of the game.

- **Game picker entry:** "Platinum Together", based on the Platinum data (Pokédex, routes, gyms, level caps).
- **Overrides:** if it changes anything from regular Platinum (Pokémon availability, trainers, levels), store those differences as a small override file in `data/games/platinum-together/` on top of the Platinum data, with sources.
- **Before building:** ask the Platinum Together team in their Discord how co-op works (shared encounters? battling together? trading?) and whether they're OK with the app naming their game. Their answer decides the group-run design below.
- **Never** bundle, download or launch the game or any ROM from the app. Link to their site instead.

### 16.2 ROM hacks

Many Nuzlocke and challenge players use ROM hacks: fan-made versions of the official games with harder bosses, more Pokémon and modern mechanics. Skim's PokeLab supports them in **Normal run** and **Nuzlocke** modes as extra entries in the game picker, each with its own data. The app never includes, downloads or links to ROMs or patches; players get those themselves, and the app links only to each hack's official page or thread.

#### Hacks to support

Ranked by how often they appear in "best ROM hack" and "best hacks to Nuzlocke" lists, how much they use real Pokémon (which keeps data work small), and how good their community documentation is.

**Wave 1: start here** (huge communities, real Pokémon, good documentation)

| Hack | Base game | Made by | Why it's a priority | App notes |
| --- | --- | --- | --- | --- |
| **Renegade Platinum** | Platinum (DS) | Drayano | One of the best-known difficulty hacks; every Sinnoh-era Pokémon, tougher bosses | Shares a lot with vanilla Platinum and Platinum Together data |
| **Pokémon Unbound** | FireRed (GBA) | Skeli | Widely called the best ROM hack ever made; new region, difficulty modes, postgame | **Boss levels scale to your team**, so level caps aren't fixed numbers (see below) |
| **Radical Red** | FireRed (GBA) | Soupacell | Known for hard, competitive-style bosses and level caps; nearly every Pokémon from Gens 1–9; Megas | Stats and moves rebalanced, so it needs species and move overrides; Hardcore mode has different boss teams |

**Wave 2** (popular challenge hacks with real Pokémon)

| Hack | Base game | Notes |
| --- | --- | --- |
| Emerald Imperium | Emerald | Strict level caps; even the easy mode is hard; new Megas |
| Emerald Seaglass | Emerald | Several difficulty modes; often recommended for a first ROM hack Nuzlocke |
| Inclement Emerald | Emerald | A gentler take on Radical Red's ideas |
| Run & Bun | Emerald | One of the hardest hacks to Nuzlocke |
| Emerald Kaizo | Emerald | Classic extreme-difficulty hack |
| Sacred Gold / Storm Silver | HeartGold / SoulSilver | Drayano's Johto difficulty hacks |
| Blaze Black 2 / Volt White 2 Redux | Black 2 / White 2 | Drayano; trainer changes are documented in a community wiki. Gen 5 hacks can't enforce level caps in-game, so the app's caps are the player's guide |

**Wave 3** (need custom data: new regions, Fakemon or new mechanics)

| Hack | Base game | Notes |
| --- | --- | --- |
| Pokémon Gaia | FireRed | Long-running, very popular hack by Spherical Ice |
| Pokémon Lazarus | Retro style | New Greek-inspired region; recent full release |
| Pokémon Pisces | Emerald | A re-imagining of Hoenn |
| Polished Crystal | Crystal | Updated stats and types |
| Pokémon Crossroads | — | Several regions in one; still in beta |

Add more over time based on what users ask for (for example through GitHub issues).

#### What each hack needs

Each hack gets a folder like the vanilla games, with a manifest and only the data that differs from its base game:

```
data/games/unbound/
  manifest.json     # id, name, base game, hack version (e.g. "2.1.1.1"), author,
                    # official page URL, difficulty modes, features, sources + credit
  species.json      # changed or new Pokémon: stats, types, abilities (only differences)
  moves.json        # changed or new moves
  learnsets.json    # changed learnsets
  encounters.json   # wild Pokémon by area
  areas.json        # area order for Nuzlocke encounters
  bosses.json       # boss teams, per difficulty mode
  level-caps.json   # per difficulty mode, or a scaling rule
```

`manifest.json` flags what the app needs to handle:

| Flag | Meaning | Example |
| --- | --- | --- |
| `difficultyModes` | Separate boss teams or caps per mode | Unbound, Radical Red (Hardcore), Seaglass |
| `levelScaling` | Boss levels depend on the player's team, not fixed numbers | Unbound |
| `levelCapsEnforced` | The hack enforces caps itself vs. players self-enforcing | Radical Red, Imperium vs. Gen 5 hacks |
| `customSpecies` | Has new species or forms that need sprites and full data | Wave 3 hacks |
| `modernMechanics` | Uses newer-gen mechanics (Fairy type, physical/special split, Megas) on an old base | Radical Red, Unbound |

#### How the app uses it

- **Game picker:** a "ROM hacks" group under the official games, each showing its base game, version and difficulty mode (chosen when creating the run).
- **Overrides:** the app loads the base game's data, then applies the hack's override files. The helper, type chart and damage calc all use the result.
- **Damage calc:** `@smogon/calc` takes per-Pokémon overrides (base stats, types), so rebalanced species work. Pick the calc generation from the hack's mechanics, not its base game.
- **Level scaling (Unbound):** instead of a fixed cap, show the rule ("bosses match your highest-level Pokémon") and calculate boss levels from the player's current team.
- **Version tracking:** hacks update often. Each run stores the hack version it was started on, and the app warns if the bundled data is for a different version.
- **Sprites:** hacks with new species need their own sprites. Only use art the hack's authors allow, with credit; otherwise show a placeholder.

#### Data sources and permission

- Most hacks have community documentation: trainer docs, level-cap lists and encounter tables, often in Google Sheets, a wiki, or the hack's Discord. These are written by community members, so **ask the authors before using their data**, credit them by name in the app, and link back.
- Record the source and hack version in every file. Never guess boss teams.
- Link only to each hack's official page or thread. **Never link to ROM or patch download sites.**
- A **"Report a data mistake"** link per game (GitHub issue template) lets players help keep data accurate.

#### Milestones

- [ ] Override system: base game data + hack override files, with tests
- [ ] `manifest.json` schema and validation; "ROM hacks" group in the game picker
- [ ] Wave 1: Renegade Platinum (closest to vanilla Platinum, so a good first test), then Unbound (level scaling), then Radical Red (rebalanced stats)
- [ ] Ask each hack's documentation authors for permission before shipping their data
- [ ] Wave 2, then Wave 3 based on demand

### 16.3 Group runs (2–4 players)

Planning for a whole group of friends instead of one player. Built for Platinum Together, but works for any game people play side by side.

- **A group** has 2–4 trainers, each with their own team (Normal run) or run (Nuzlocke).
- **Group view:**
  - Coverage across all teams: "Nobody in the group has a Fire type for Gardenia."
  - Optional "no duplicates across the group" rule, so friends don't all use the same Pokémon.
  - Group boss prep: suggests which trainer's Pokémon handle the next gym best.
- **Group Nuzlocke:** Soul Link extended to up to 4 players: encounters on the same route are linked, and if one dies, the linked ones die too.
- **Group team sheet:** all trainers' teams on one sheet, for posting in Discord.
- **Sharing without a server:** export the group or run as a share code or file; friends import it and merge updates. Live sync waits for the optional accounts/database idea.

Database additions (as a new migration):

```sql
CREATE TABLE groups (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, game TEXT NOT NULL,
  rules TEXT NOT NULL,          -- JSON: {"noDuplicates":true,"soulLink":true,...}
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  trainer_name TEXT NOT NULL,
  team_id TEXT REFERENCES teams(id),    -- Normal run
  run_id TEXT REFERENCES runs(id),      -- Nuzlocke
  is_me INTEGER NOT NULL DEFAULT 0,     -- the local player
  PRIMARY KEY (group_id, trainer_name)
);
CREATE TABLE soul_links (               -- linked encounters across a group's runs
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  area TEXT NOT NULL,
  links TEXT NOT NULL,                  -- JSON: {trainer_name: run_pokemon_id}
  PRIMARY KEY (group_id, area)
);
```

### 16.4 Save file import

Read the player's own save file (for example a Platinum `.sav`) and import their party and box into a team or Nuzlocke run, so they don't have to enter Pokémon by hand.

- Gen 4 save formats are well documented by the Pokémon save-editing community (the same groundwork tools like PKHeX build on).
- **Read-only:** never modify save files.
- Only the user's own files, opened with the Save As / Open dialog. The app never deals with ROMs.
- Start with one generation (Gen 4, matching Platinum) and add more later.

### 16.5 Other ideas

- Randomizer support (randomized encounters and trainers can't be pre-loaded, so this would need manual entry or save file import).
- Optional accounts and cloud sync for teams and group runs (the "someday database" idea).
- macOS and Linux builds (section 15).

