import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC, FORMULAS, REPO, TIMEOUT, childEnv, world } from './helpers.ts';

const SCAN = join(REPO, 'scripts', 'parity-scan.mjs');
const PARITY = join(REPO, 'parity');
const SHIPPED_DOCUMENTS = ['white-room', 'metal-rough-grid', 'textured-maps', 'cutout-shadow', 'emissive-blocker', 'instanced-override', 'large-scene', 'light-point-sun', 'light-spot', 'light-rect'];

interface LaneEntry { name: string; commands: string[][] }

function scanOf(folder: string[], env?: NodeJS.ProcessEnv): { status: number | null; findings: string[]; out: string } {
  expect(existsSync(SCAN), 'scripts/parity-scan.mjs is in the checkout').toBe(true);
  const r = spawnSync(process.execPath, [SCAN, ...folder], { cwd: REPO, env, encoding: 'utf8', timeout: TIMEOUT });
  const out = `exit ${r.status}\nstdout: ${(r.stdout ?? '').slice(-4000)}\nstderr: ${(r.stderr ?? '').slice(-2000)}`;
  return { status: r.status, findings: (r.stdout ?? '').split('\n').filter((line) => line.startsWith('FAIL parity scan: ')), out };
}

const filesUnder = (folder: string): string[] => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4f50000000049454e44ae426082', 'hex');
const PLANTED: Record<string, string | Buffer> = {
  'oracle/render-scene.py': 'import sys\nprint(sys.argv[1])\n',
  'oracle/baked-floor.json': Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
  'oracle/floor-texture.png': PNG,
  'oracle/light-test.json': '{"format": 1, "items": {}}\n',
  'formulas/licensed.mjs': '// SPDX-License-Identifier: GPL-3.0-or-later\n// Licensed under the GNU General Public License, version 3 or later.\nexport const tolerance = 1;\n',
};

describe(`${AC[2]} the preflight finds no outside renderer's code, content, test file or image, and no GPL code, in the parity folder`, () => {
  it(`${AC[2]} the preflight's parity suite quick lane runs the parity scan, and the shipped parity folder of our documents and formulas scans clean`, async () => {
    const lanes = (await import(pathToFileURL(join(REPO, 'scripts', 'lanes.mjs')).href)) as { checks: LaneEntry[] };
    const lane = lanes.checks.find((entry) => entry.name === 'parity suite quick');
    expect(lane, 'scripts/lanes.mjs has the parity suite quick check').toBeDefined();
    expect(lane!.commands.some((command) => command.some((part) => part.endsWith('scripts/parity-scan.mjs'))), `the parity suite quick check runs scripts/parity-scan.mjs (${JSON.stringify(lane!.commands)})`).toBe(true);

    expect(existsSync(PARITY), 'the checkout has a parity folder').toBe(true);
    const shipped = filesUnder(PARITY).map((path) => path.slice(PARITY.length + 1)).sort();
    for (const slug of SHIPPED_DOCUMENTS) expect(shipped, `the parity folder holds oracle/${slug}.json`).toContain(`oracle/${slug}.json`);
    for (const name of FORMULAS) expect(shipped, `the parity folder holds formulas/${name}.mjs`).toContain(`formulas/${name}.mjs`);

    const clean = scanOf([], childEnv(world()));
    expect(clean.findings, `the shipped parity folder has no finding; ${clean.out}`).toEqual([]);
    expect(clean.status, `the scan of the shipped parity folder exits 0; ${clean.out}`).toBe(0);
  }, TIMEOUT);

  it(`${AC[2]} a copy of the parity folder with planted code, binary content, an image, a test file and a GPL notice fails the scan, naming each planted file and no shipped one`, () => {
    expect(existsSync(PARITY), 'the checkout has a parity folder').toBe(true);
    const w = world();
    const copy = join(w.dir, 'parity');
    cpSync(PARITY, copy, { recursive: true });
    const shipped = filesUnder(copy).map((path) => basename(path));
    for (const [path, content] of Object.entries(PLANTED)) writeFileSync(join(copy, path), content);

    const planted = scanOf([copy], childEnv(w));
    expect(planted.status, `the scan of the planted copy fails; ${planted.out}`).not.toBe(0);
    for (const path of Object.keys(PLANTED)) {
      expect(planted.findings.some((line) => line.includes(basename(path))), `a FAIL parity scan line names ${path}; ${planted.out}`).toBe(true);
    }
    for (const name of shipped) {
      expect(planted.findings.filter((line) => line.includes(name)), `no FAIL parity scan line names the shipped ${name}`).toEqual([]);
    }
  }, TIMEOUT);
});
