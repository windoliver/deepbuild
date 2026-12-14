import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';

const GUARD = fileURLToPath(new URL('../scripts/display-text-guard.mjs', import.meta.url));

const call = fc.constantFrom('shown("idle")', 'crate::copy::text("k")', 'copy :: fill("k", &n)', 'copy::english("k")', 'super::shown(key)');
const chain = fc.constantFrom('', '.to_string()', '.as_str()', '.trim()', '.to_lowercase().as_str()');
const wrap = fc.constantFrom((x) => x, (x) => `Some(${x})`, (x) => `&${x}`, (x) => `(${x})`, (x) => `[${x}][0]`);
const shown = fc.tuple(call, chain, wrap).map(([c, s, w]) => ({ text: w(`${c}${s}`), shown: true }));
const plain = fc.constantFrom('state.word', '"idle"', 'is_shown("k")', 'self.shown("k")', 'row.shown("k").as_str()', 'my_shown("k")', 'copy::textual("k")', 'entry.cause.as_str()', 'Some(code)')
  .map((text) => ({ text, shown: false }));
const operand = fc.oneof(shown, plain);
const context = fc.constantFrom((c) => `let a = ${c};`, (c) => `if ${c} { go(); }`, (c) => `f(1, ${c});`, (c) => `let a = ready && ${c};`, (c) => `let a = ${c} || done;`);
const comparison = fc.tuple(operand, fc.constantFrom('==', '!='), operand, context).map(([left, op, right, put]) => ({
  line: `    ${put(`${left.text} ${op} ${right.text}`)}`,
  flagged: left.shown || right.shown,
}));

test('a comparison is flagged exactly when either whole operand calls for shown words, as 57252bd13 fixed (150 cases, seed 1456)', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'display-text-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'packages/hub/src'), { recursive: true });
  mkdirSync(join(root, 'crates/deep-app/src'), { recursive: true });
  writeFileSync(join(root, 'packages/hub/src/status.ts'), '');
  fc.assert(fc.property(fc.array(comparison, { minLength: 1, maxLength: 6 }), (lines) => {
    const source = ['fn f() {', ...lines.map((l) => l.line), '}', ''].join('\n');
    writeFileSync(join(root, 'crates/deep-app/src/states.rs'), source);
    const run = spawnSync(process.execPath, [GUARD, '--root', root], { encoding: 'utf8' });
    const found = [...run.stdout.matchAll(/states\.rs:(\d+):/g)].map((m) => Number(m[1]));
    const wanted = lines.flatMap((l, k) => (l.flagged ? [k + 2] : []));
    assert.deepEqual(found, wanted, source);
    assert.equal(run.status, wanted.length ? 1 : 0, source);
  }), { seed: 1456, numRuns: 150 });
});
