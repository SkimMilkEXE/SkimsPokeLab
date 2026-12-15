<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="Skim's PokeLab icon" width="96">
</p>

<h1 align="center">Skim's PokeLab</h1>

<p align="center">
  A Windows team builder for Pokémon with Competitive, Normal run and Nuzlocke modes.<br>
  Part of the <a href="https://skimmilkexe.dev/software">SkimMilk.EXE</a> app family.
</p>

<p align="center">
  <img src="docs/hero.png" alt="Skim's PokeLab team screen" width="800">
</p>

> Early development. The app is a skeleton for now; see the [plan](docs/Skims%20PokeLab%20Desktop%20App%20Plan.md) for what's coming.

## Features

- **Three modes:** Competitive (Showdown formats and legality), Normal run (only what you can catch in your game) and Nuzlocke (encounters, box, graveyard and level caps).
- **Full team builder:** saved teams, Pokédex with forms, an in-depth editor, type matchups, attack coverage and speed order.
- **Helpers that show their work:** teammate suggestions, threat checks and set auto-fill from Smogon usage stats and real damage calcs. Every suggestion shows the numbers behind it.
- **Showdown import and export:** paste a team in, copy it back out, or print a team sheet.
- **Offline first:** usage stats download once a month; everything else is bundled.

## Install

There's no release yet. Once there is, download `Skims-PokeLab_x.y.z_x64-setup.exe` from the [latest release](https://github.com/SkimMilkEXE/SkimsPokeLab/releases/latest) and run it.

- Windows 10 or 11 (64-bit). Nothing else needs installing.
- Teams and settings are stored in `%AppData%\dev.skimmilkexe.pokelab`.
- The installer isn't signed, so Windows SmartScreen may warn you. Click **More info**, then **Run anyway**.

## Build from source

You need [Node.js](https://nodejs.org/) 24 LTS and [Rust](https://www.rust-lang.org/tools/install) (stable), plus the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for Windows.

```sh
npm ci               # install packages
npm run tauri dev    # run the desktop app
npm start            # run the UI only in a browser
npm test             # unit tests
npm run lint         # lint with angular-eslint
npm run tauri build  # build the NSIS installer
```

### Tech

- [Angular](https://angular.dev/) 22 with standalone components, signals and SCSS
- [Tauri](https://v2.tauri.app/) 2 desktop shell (Rust)
- Unit tests with [Vitest](https://vitest.dev/)

```
src/app/     angular app
src-tauri/   tauri shell, config and capabilities
docs/        plans and design notes
```

## License

[MIT](LICENSE). Pokémon is © Nintendo, Game Freak and The Pokémon Company. This is a free, non-commercial fan project.
