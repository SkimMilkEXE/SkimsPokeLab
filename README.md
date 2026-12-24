<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="Skim's PokeLab icon" width="96">
</p>

<h1 align="center">Skim's PokeLab</h1>

<p align="center">
  A Windows team planner for Pokémon, with Competitive, Normal run and Nuzlocke modes.<br>
  Part of the <a href="https://skimmilkexe.dev/software">SkimMilk.EXE</a> app family.
</p>

<p align="center">
  <img src="docs/hero.png" alt="A Competitive team on the Team screen, with six Pokémon and the helper's suggestions" width="800">
</p>

## Features

- **Three modes:** each team picks one. Competitive plans for a Showdown format, Normal run plans a playthrough of one game, and Nuzlocke tracks a run.
- **Full team builder:** saved teams in folders, a Pokédex with every form, and an editor for moves, items, abilities, natures, EVs and IVs. Competitive-only fields stay hidden in the other modes until you click **Show advanced**.
- **Legality checks:** Competitive teams are checked against the format's real rules, using the same validator as Pokémon Showdown.
- **Analysis:** type matchups, attack coverage and speed order for the whole team, plus a damage calculator, a type chart and a coverage calculator.
- **Competitive helper:** teammate suggestions, a threat check against the format's most used Pokémon, a role checklist and set auto-fill, all from Smogon's monthly usage stats.
- **Normal run helper:** where to catch each Pokémon in your game, how it evolves, which gyms your team can't handle and what to catch for them.
- **Nuzlocke tracker:** log the first encounter in each area, move catches between party, box and graveyard, and follow the level cap for the next boss. Boss prep picks your best six living Pokémon for the next fight from real damage calcs, and suggests what to catch next.
- **Soul Link:** link a Nuzlocke run with a friend's by swapping share codes, by hand or live while you both play. Your first catches in the same area become a pair, and the app shows both runs side by side and tells you what to fix (a pair to bury, a pair to box together) with the reason. It never changes your run without a click.
- **Every suggestion shows why:** usage percentages, damage ranges and the data source (format, month, rating cutoff) are listed next to each one. Nothing comes from AI.
- **Showdown import and export:** paste a team in and copy it back out.
- **Team sheets:** a full sheet or an open team sheet that hides EVs, IVs and nature, ready to print, save as PDF or save as an image.
- **Works offline:** the Pokédex and game data are built in, and a recent month of usage stats ships with the app. Newer stats download on their own.
- **Updates itself:** when a new version is out, a banner offers to install it. Nothing installs until you click **Update now**.

<p align="center">
  <img src="docs/editor.png" alt="The Editor with a Pokémon's moves, stats and usage panel" width="800">
</p>

<p align="center">
  <img src="docs/threats.png" alt="The threat check listing the format's top threats with damage calcs" width="800">
</p>

<p align="center">
  <img src="docs/nuzlocke.png" alt="A Nuzlocke run with encounters by area, the box and boss prep" width="800">
</p>

<p align="center">
  <img src="docs/sheet.png" alt="An open team sheet ready to print" width="800">
</p>

## Install

Download the `x64-setup.exe` file from the [latest release](https://github.com/SkimMilkEXE/SkimsPokeLab/releases/latest) and run it.

- Windows 10 or 11, 64-bit. Nothing else needs installing.
- It installs for your user only, so no admin prompt.
- Teams, runs and downloaded stats are stored in `%AppData%\dev.skimmilkexe.pokelab`. Uninstalling keeps them, so a reinstall picks up where you left off.
- The installer isn't code-signed, so Windows SmartScreen may warn you. Click **More info**, then **Run anyway**.

## Does it go online?

Only for these things:

- **Usage stats:** on launch, at most once a day per format, it checks [Smogon's stats page](https://www.smogon.com/stats/) for a newer month for the formats you have Competitive teams in. A month it already has is never downloaded again.
- **App updates:** on launch it checks this repository's latest release. You can turn this off in **Settings** under **App updates**.
- **Soul Link live sync:** only while you have it on for a run. Your share code goes through a small relay to your partner and isn't stored there.

There's no account and no tracking. Your teams stay on your computer.

## How do Soul Link codes work?

Turn on **Soul Link with a partner** when you start a run. On the run screen, the **Partner** panel has **Copy code** and **Save as file**; send the code to your partner however you like (Discord, a message, a file). Paste their code into **Update partner** to see their run next to yours.

- **By hand, nothing goes online.** A code is only as current as the last one your partner sent, so swap codes after each session.
- **Live sync:** under **Live sync**, one of you clicks **Start a room** and sends the room code (like `ABCDE-FGH23`); the other enters it and clicks **Join**. From then on your code is sent whenever your run changes, and theirs arrives the same way while you're both online. The relay passes codes straight through and keeps nothing. Anyone with the room code can see the codes sent to it, so only give it to your partner. **Stop live sync** leaves the room; your partner's last code stays.
- **What a code holds:** your trainer name (set in **Settings**), the game, your rules, each catch (species, nickname, level, area, party or box, and where it fainted) and the bosses you've beaten. No moves, EVs or anything else from your computer.
- **The rules:** a pair faints together, a failed area breaks its pair, and a pair is in the party or box together. Linking starters and a type clause (within your party or across both) are optional. Rules follow the common community versions from [Nuzlocke University](https://nuzlockeuniversity.ca/nuzlocke-variants/soul-link-nuzlocke-rules/).
- **Different area names:** both players usually play the same game or a paired version, where areas match by name. If an area is spelled differently, link it by hand in the pair list.

## Where does the data come from?

- **Pokédex, encounters, evolutions, learnsets and sprites:** [PokéAPI](https://pokeapi.co/), built into the app.
- **Encounters for Brilliant Diamond, Shining Pearl, Scarlet and Violet:** the open-source [Pokémon Nuzlocke Tracker](https://github.com/Bassel-T/nuzlocke.app) (BSD 3-Clause), since PokéAPI has none for those games.
- **Renegade Platinum:** areas, boss teams and Pokémon and move changes from the same tracker. The hack is made by [Drayano](https://projectpokemon.org/home/profile/5596-drayano/content/).
- **Format rules and legality:** [Pokémon Showdown](https://github.com/smogon/pokemon-showdown), through [`@pkmn/sim`](https://github.com/pkmn/ps).
- **Damage calcs:** [`@smogon/calc`](https://github.com/smogon/damage-calc), the same calculator Showdown uses.
- **Usage stats:** [Smogon](https://www.smogon.com/stats/) monthly statistics. Only the numbers are used, never Smogon's written sets.
- **Gym leaders, Elite Four and champions:** compiled by hand from [Pokémon Database](https://pokemondb.net/), with the source pages recorded in each file under `data/games/`.

The full list, with licenses, is in **Settings** under **About and credits**, and in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Notes and limits

- **Windows only:** macOS and Linux may come later.
- **Encounters without levels:** Brilliant Diamond, Shining Pearl, Scarlet and Violet list which Pokémon are found in each area, in story order, but not their levels, rates or how to find them (grass, surfing and so on).
- **Missing encounter data:** Legends: Arceus and Legends: Z-A have no encounter data. Those games still get their Pokédex and evolutions, but no "where to catch it". You can still add Pokémon to a run by hand on the Team screen.
- **Boss lists:** only Emerald, Platinum and Black 2/White 2 have gym leaders, Elite Four and champion teams so far. They list species and levels only, so boss prep estimates a boss's attacks from its types and labels them as estimates.
- **Area order:** PokéAPI has no route order, so Nuzlocke areas are sorted by their wild Pokémon levels. It's close to story order, but not exact. Brilliant Diamond, Shining Pearl, Scarlet and Violet use their source's story order.
- **Usage stats:** Smogon only has stats for ladder formats. Other formats get legality checks and calcs, but no usage-based suggestions. Pokémon on fewer teams than the minimum in **Settings** are flagged as a small sample and left out.
- **Fonts:** **Settings** has a dyslexia-friendly font (OpenDyslexic) under **Appearance**.

## Build from source

You need [Node.js](https://nodejs.org/) 24 LTS and [Rust](https://www.rust-lang.org/tools/install) 1.94 or newer, plus the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for Windows.

```sh
npm ci               # install packages
npm run tauri dev    # run the desktop app
npm start            # run the UI only in a browser, with in-memory data
npm test             # unit tests
npm run lint         # lint with angular-eslint
npm run build-data   # rebuild the bundled dex data and sprite sheet from PokéAPI
npm run build-stats  # refresh the bundled usage stats snapshot (before each release)
npm run test:scripts # tests for the data build script
npm run tauri build  # build the NSIS installer (needs TAURI_SIGNING_PRIVATE_KEY set)

cd relay             # the soul link live sync relay, a Cloudflare Worker
npm ci
npm run dev          # run it locally on port 8787 (dev builds of the app connect here)
npm run deploy       # deploy it to your Cloudflare account
```

Releases are built by GitHub Actions: bump the version in `package.json` and `src-tauri/tauri.conf.json`, then push a tag like `v1.0.0`. The workflow makes a draft release to check and publish.

### Tech

- [Angular](https://angular.dev/) 22 with standalone components, signals and SCSS, no component library
- [Tauri](https://v2.tauri.app/) 2 desktop shell, with the sql, http, dialog, fs, updater and process plugins
- SQLite through [tauri-plugin-sql](https://v2.tauri.app/plugin/sql/), with numbered migrations so saved teams survive every update
- [`@pkmn/sim`](https://github.com/pkmn/ps) for format rules, validation and Showdown text, and [`@smogon/calc`](https://github.com/smogon/damage-calc) for damage, both lazy-loaded so the app opens fast
- Bulk damage calcs (threat check, boss prep) run in a Web Worker so the screen never freezes
- Soul Link live sync through a [Cloudflare Worker](https://developers.cloudflare.com/workers/) with one [Durable Object](https://developers.cloudflare.com/durable-objects/) per room, using WebSocket hibernation; it forwards share codes and stores nothing
- Dex data from [PokéAPI](https://pokeapi.co/) prebuilt at a pinned commit; sprite sheet packed with [sharp](https://sharp.pixelplumbing.com/)
- Unit tests with [Vitest](https://vitest.dev/) for all game logic: stat formulas, type charts, legality, Showdown text, helper scoring, threat checks, Nuzlocke rules and boss prep, plus a schema check of every boss file. The data build script is tested with `node:test`

```
src/app/
  core/       pure game logic and rules, no Angular or Tauri, with tests
  data/       repositories, SQLite migrations, in-memory mocks
  services/   showdown, calc, helper, stats and app updates
  workers/    damage calc and stats parsing off the UI thread
  pages/      one folder per screen
  shared/     sprite, type chip, icons, format picker
src/assets/   bundled dex data, sprite sheet and usage stats snapshot (generated)
data/games/   curated boss lists per game, with sources
scripts/      data and usage stats build scripts
src-tauri/    tauri shell, config and capabilities
relay/        soul link live sync relay (Cloudflare Worker)
```

## License

[MIT](LICENSE). Pokémon and Pokémon character names are trademarks of Nintendo. Pokémon is © Nintendo, Game Freak and The Pokémon Company. This is a free, non-commercial fan project and is not affiliated with or endorsed by them. Bundled data, libraries and fonts are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
