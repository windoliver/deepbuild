import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { AC, REPO } from './helpers.ts';

interface Holder { entry?: string; module?: string; section?: string }

test(`${AC[2]} node scripts/canvas-closures.mjs paths passes with scene3d's mark.bar@1 in the sealed listing`, () => {
  const listing = JSON.parse(readFileSync(join(REPO, 'packages/contracts/canvas-paths.json'), 'utf8')) as { entries?: Holder[] };
  const bar = (listing.entries ?? []).filter((h) => h.entry === 'mark.bar@1');
  expect(bar.map((h) => h.module), 'packages/contracts/canvas-paths.json lists mark.bar@1 once, from scene3d').toEqual(['scene3d']);
  const run = spawnSync(process.execPath, ['scripts/canvas-closures.mjs', 'paths'], { cwd: REPO, encoding: 'utf8', timeout: 120_000 });
  const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  expect(out, 'the paths lane names no FAIL').not.toMatch(/^FAIL paths:/m);
  expect(out, 'the paths lane prints its PASS line').toMatch(/^PASS paths: /m);
  expect(run.status, `the paths lane exits 0:\n${out.slice(-3000)}`).toBe(0);
}, 180_000);
