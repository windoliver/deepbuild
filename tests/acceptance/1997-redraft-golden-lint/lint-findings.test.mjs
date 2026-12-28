import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { canvasLint, CRATES, crateOf, lintKey, lintLines, ROOT, tidy } from './helpers.mjs';

const ISSUE = /\(#\d+, added \d{4}-\d{2}-\d{2}\)$/;

test('#1997.8a4b28f2 the canvas lint findings in deep-canvas, deep-canvas-scene3d, deep-scene3d-render, deep-codecs and deep-gpu-layer are zero, or each is listed in scripts/known-failures.json with an issue', () => {
  const run = canvasLint(ROOT);
  const lines = lintLines(run.stdout);
  const blocked = lines.filter(({ state }) => state === 'BLOCKED' || state === 'INVALID');
  if (blocked.length || !lines.length) assert.fail(`BLOCKED: the canvas lint gave no reading of this checkout (exit ${run.status})\n${tidy(blocked.map(({ line }) => line).join('\n') || run.stdout)}\n${tidy(run.stderr).slice(-2000)}`);
  const { lint = {}, lintIssues = {} } = JSON.parse(readFileSync(join(ROOT, 'scripts/known-failures.json'), 'utf8'));
  const ours = lines.filter(({ state, message }) => state === 'FAIL' && CRATES.includes(crateOf(message)));
  const counts = new Map();
  const unlisted = [];
  for (const { message } of ours) {
    const key = lintKey(message);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (counts.get(key) > (lint[key] ?? 0)) unlisted.push(`${crateOf(message)}: ${message} (not listed under lint in scripts/known-failures.json as ${JSON.stringify(key)})`);
    else if (!ISSUE.test(lintIssues[key] ?? '')) unlisted.push(`${crateOf(message)}: ${message} (listed, but lintIssues names no issue for it)`);
  }
  if (unlisted.length) assert.fail(`${unlisted.length} of the canvas lint's ${ours.length} findings in ${CRATES.join(', ')} are not listed with an issue:\n${tidy(unlisted.join('\n'))}`);
});
