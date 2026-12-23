# Instructions for AI collaborators

This applies to any assistant working here: ChatGPT/Codex, Claude or another. Brent is the game's designer and makes the design calls.

## Before you change anything

- Read `docs/design-decisions.md`. It holds the rules in force; older documents and the 2014 sources can contradict it.
- Pull the latest `main` and check open pull requests. More than one assistant works here.

## Commands

Node 22.

```
npm ci            # once
npm run build     # bundles src/ into dist/index.html
npm test          # builds, then runs every test; browser tests skip without Playwright
npm run test:unit # rules tests only, fast
npm run fuzz      # 300 random games, checks for crashes
```

## Where things go

- `src/engine.js`: rules. All changes go through `act(state, action)`; illegal moves throw `RuleError`. State is plain JSON and randomness comes from the seeded generator in `src/rng.js`, so never use `Math.random` or touch the page in the engine.
- `src/data/`: level, unit and card data.
- `src/variants.js`: one switch per undecided rule. Each option cites its source.
- `src/bridged.js`: the list of invented content.
- `src/actions.js`: what a card can do at a spot on the map.
- `src/ui.js`, `src/map3d.js`, `src/style.css`: the interface.
- `build.mjs` joins the source files into one script in a fixed order and strips `import` lines. A new source file must be added to its `order` list, and top-level names must be unique across files.

## Rules for changes

1. Work on a branch and open a pull request. Don't push to `main`: merging there publishes the live game.
2. Keep one topic per pull request, and say what a player will notice.
3. Don't settle a design question yourself. Add the idea as a variant, leave the default alone, and ask Brent. Change a default only when Brent asks.
4. If you invent content or a rule to fill a gap, add it to `src/bridged.js` so it shows a "Bridged" badge.
5. Add or update a test for every rule change. Don't weaken a test to make it pass.
6. When Brent settles a rule, update `docs/design-decisions.md` in the same pull request.
7. Don't commit `dist/`. It is built automatically.
8. This repository is meant to be public. Never commit passwords, keys, email addresses or private links.

## Taste

- The tone is a comedy dungeon crawl about rookie heroes.
- Avoid tokens that pile up. Keep attacks quick to resolve.
- Every rule must work at a real table with cards and dice.
- Check interface changes at iPhone size with touch.
