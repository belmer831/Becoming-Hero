import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('random play across random rule variants never crashes the engine', () => {
  const out = execFileSync(process.execPath, ['tools/fuzz.mjs', '60', '300'], { encoding: 'utf8' });
  assert.match(out, /crashes 0/, out);
});
