import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KIND, REPO, isObject, show } from './helpers.ts';

const ID = '#4913.9b3dade4';

describe(`${ID} the paths lane passes with mark.bar@1's entry`, () => {
  it(`${ID} node scripts/canvas-closures.mjs paths passes, and mark.bar@1 is in the sealed listing, scene3d's paths.json and the Marks in 3D Paths row`, () => {
    const r = spawnSync(process.execPath, ['scripts/canvas-closures.mjs', 'paths'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const out = r.stdout ?? '';
    const fails = out.split('\n').filter((l) => l.startsWith('FAIL') || l.startsWith('BLOCKED'));
    expect(fails, `${ID}: the paths lane fails nothing`).toEqual([]);
    expect(out, `${ID}: the paths lane prints its PASS line`).toMatch(/^PASS paths: /m);
    expect(r.status, `${ID}: the paths lane exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);

    const listing = JSON.parse(readFileSync(join(REPO, 'packages/contracts/canvas-paths.json'), 'utf8')) as { entries?: unknown[] };
    const entry = (listing.entries ?? []).find((e) => isObject(e) && e['entry'] === KIND);
    expect(isObject(entry) && entry['module'] === 'scene3d' && entry['section'] === 'Marks in 3D', `${ID}: the sealed listing holds ${KIND} from scene3d in Marks in 3D: ${show(entry)}`).toBe(true);

    const own = JSON.parse(readFileSync(join(REPO, 'crates/deep-canvas-scene3d/src/paths.json'), 'utf8')) as Record<string, unknown>;
    expect(isObject(own[KIND]) && (own[KIND] as Record<string, unknown>)['section'], `${ID}: scene3d's paths.json gives ${KIND} its line: ${show(own[KIND])}`).toBe('Marks in 3D');

    const doc = readFileSync(join(REPO, 'docs/canvas-primitives.md'), 'utf8').split('\n');
    const heading = doc.findIndex((l) => l.trimEnd() === '#### Marks in 3D');
    expect(heading, `${ID}: the reference has a Marks in 3D section`).toBeGreaterThanOrEqual(0);
    const next = doc.findIndex((l, i) => i > heading && /^#{1,4} /.test(l));
    const section = doc.slice(heading, next < 0 ? undefined : next);
    const label = section.findIndex((l) => l.trim() === '**Paths**');
    const row = section.slice(label + 1).filter((l) => l.trim().startsWith('|'));
    expect(label >= 0 && row.some((l) => l.trim().startsWith(`| \`${KIND}\` |`)), `${ID}: the Marks in 3D Paths row has a line for ${KIND}: ${row.join('\n')}`).toBe(true);
  }, 120_000);
});
