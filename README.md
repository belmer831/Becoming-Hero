# Becoming Hero

Digital rules sandbox for **Becoming Hero**, a cooperative-versus-DM dungeon crawl board game. One person plays the Dungeon Master and all three heroes (Terrence the Troll, Leah the Thief, Warren the Wizard) through the first level, **The Cellars**. It is a rapid-iteration tool for testing rules, not a digital edition of the game.

## Play it

**https://belmer831.github.io/Becoming-Hero/** (works on a phone). It updates each time a change is merged into `main`.

<img src="docs/images/prototype.png" alt="The prototype on a phone: the 3D map, the active hero and a hand of cards" width="320">

## Contribute

Read [AGENTS.md](AGENTS.md) first, whether you are a person or an AI assistant. The rules in force and the open questions are in [docs/design-decisions.md](docs/design-decisions.md); the rest of the design notes are in [docs/](docs/README.md).

Plain JavaScript modules, Node 22.

```
npm ci            # once: three.js and esbuild, used by the build
npm run build     # bundles src/ and three.js into dist/index.html, one file you can open directly
npm test          # builds, then runs all tests (browser tests skip without Playwright)
npm run test:unit # rules tests only
npm run fuzz      # longer random-play run (300 games)
```

## Layout

- `src/data/` – level, units and cards, transcribed from the 2014 design files (October "No Grid" files are canonical).
- `src/variants.js` – one switch per open design decision, each option citing its source file.
- `test/drag.e2e.test.js`: browser tests (Playwright, iPhone size, touch) for dragging cards onto the map, including the iOS case where touch-action is ignored. `npm run e2e`; skipped if Playwright is missing.
- `src/actions.js`: what a card can do at a map spot, play-over-discard collapsing, auto-run on a lone action, Sun deck timing (tested in test/actions.test.js).
- `src/engine.js` – rules engine (`act(state, action)`); illegal moves throw `RuleError`.
- `src/bridged.js` – every piece of content or rule invented to fill a gap, shown with a "Bridged" badge in the UI.
- `src/ui.js`, `src/style.css` – the browser interface.
- `src/map3d.js` – the 3D board (three.js): floors, walls, doors, props and pawns. The flat SVG map is still there: turn off "3D map" in the ⚙ menu, or open with `#flat`.
- `test/` – unit tests. `tools/fuzz.mjs` – random-play fuzzer.

## Rights

No open-source licence has been chosen, so the game's design, text, art and code remain all rights reserved.
