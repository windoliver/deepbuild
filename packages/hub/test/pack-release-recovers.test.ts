import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { Canvas } from '../src/canvas.js';
import { Packs } from '../src/packs.js';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const home = () => { const root = mkdtempSync(join(tmpdir(), 'packs-4478-')); roots.push(root); return root; };

function core(failing: number): { canvas: Canvas; calls: () => number } {
  let calls = 0;
  const canvas = {
    call: async (world: { file: { packs: { id: string; dir: string }[] } }) => {
      calls += 1;
      if (calls <= failing) throw Error('the canvas core is still starting');
      return { reply: { packs: world.file.packs.map(({ id, dir }) => ({ pack: id, version: (JSON.parse(readFileSync(join(dir, 'pack.json'), 'utf8')) as { version: string }).version, state: 'installed', issues: [], checks: 1 })) } };
    },
  } as unknown as Canvas;
  return { canvas, calls: () => calls };
}

it('#4478 a check that failed for a moment is run again on the next shipped(canvas), and every shipped pack installs', async () => {
  const packs = new Packs(home());
  const { canvas, calls } = core(1);
  const first = await packs.shipped(canvas);
  expect(first.length).toBeGreaterThan(0);
  expect(first.filter((row) => row.state === 'not_checked').map((row) => row.issues)).toContainEqual(['the canvas core is still starting']);
  const second = await packs.shipped(canvas);
  expect(calls()).toBe(2);
  expect(second.filter((row) => row.state !== 'installed' && row.state !== 'refused')).toEqual([]);
  expect(second.filter((row) => row.state === 'installed').length).toBe(first.filter((row) => row.state === 'not_checked').length);
});

it('#4478 a stored pack whose bytes were changed on disk is refused when the store reads it again', async () => {
  const root = home();
  const packs = new Packs(root);
  await packs.shipped(core(0).canvas);
  const [file] = readdirSync(join(root, 'packs')).filter((name) => name.endsWith('.json'));
  const stored = JSON.parse(readFileSync(join(root, 'packs', file!), 'utf8')) as { ref: string; manifest: Record<string, unknown> };
  expect(packs.get(stored.ref)?.ref).toBe(stored.ref);
  writeFileSync(join(root, 'packs', file!), JSON.stringify({ ...stored, manifest: { ...stored.manifest, license: 'changed after install' } }));
  for (const safe of [false, true]) expect(new Packs(root, safe).get(stored.ref)?.ref, `safe: ${safe}`).toBeUndefined();
});
