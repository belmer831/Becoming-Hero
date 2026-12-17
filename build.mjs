// Bundles src/ into dist/index.html (one self-contained file).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const order = ['src/rng.js', 'src/variants.js', 'src/dice.js', 'src/data/units.js', 'src/data/cards.js', 'src/data/cellars.js', 'src/art.js', 'src/bridged.js', 'src/engine.js', 'src/actions.js'];
let code = '';
const engineExports = [];
for (const f of order) {
  let t = readFileSync(f, 'utf8');
  t = t.replace(/^import [^;]+;\s*$/gm, '');
  if (f === 'src/engine.js') for (const m of t.matchAll(/^export (?:function|const|class) (\w+)/gm)) engineExports.push(m[1]);
  t = t.replace(/^export /gm, '');
  code += `\n// ---- ${f}\n${t}`;
}
code += `\nconst E = { ${engineExports.join(', ')} };\n`;
code += readFileSync('src/ui.js', 'utf8');
const css = readFileSync('src/style.css', 'utf8');
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Becoming Hero prototype</title>
<meta name="claude:search" content="A digital rules sandbox for a tabletop dungeon crawl board game. One person plays the dungeon master and three heroes on a map of a rival clan's cellars, playing cards, rolling custom dice and switching between rule variants. Dark tavern style with a coloured room map and parchment cards.">
<style>${css}</style></head>
<body><div id="app"></div>
<script>
(() => {
${code}
})();
</script></body></html>`;
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
console.log('dist/index.html', html.length, 'bytes');
