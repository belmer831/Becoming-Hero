# Becoming Hero

Digital rules sandbox for **Becoming Hero**, a cooperative-versus-DM dungeon crawl board game. One person plays the Dungeon Master and all three heroes (Terrence the Troll, Leah the Thief, Warren the Wizard) through the first level, **The Cellars**. It is a rapid-iteration tool for testing rules, not a digital edition of the game.

## Run it

Open `dist/index.html` in a browser. No server or install needed.

## Develop

Plain JavaScript ES modules, Node 22, no dependencies.

```
npm test        # faithfulness tests for The Cellars, rules and dice odds, plus a random-play crash test
npm install     # once: three.js and esbuild, used by the build
npm run build   # bundles src/ (and three.js) into dist/index.html
npm run fuzz    # longer random-play run (300 games)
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
