import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { DOC, present, scenario } from '../../../tests/acceptance/501/helpers.ts';
import { buildShow, python, type JsonObject } from '../../../tests/acceptance/1635/helpers.ts';
import { box, unlit } from '../../../tests/acceptance/419/helpers.ts';
import { exrExport, PX_PER_M, scene } from '../../../tests/acceptance/1783/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = process.env['DEEP_1783_EVIDENCE_OUT'] ?? mkdtempSync(join(tmpdir(), 'deep-1783-evidence-'));
const BASE_BIN = process.env['DEEP_1783_BASE_BIN'];

function splitPlane(evidence: string): JsonObject {
  return scene(evidence, 'split plane', {
    'm-left': unlit([1, 1, 1]),
    'm-right': unlit([0.25, 0.25, 0.25]),
    plane: {
      kind: 'lathe@1',
      params: { outline: [[1, -1.5], [1, 0], [1, 1.5]], rim: [[-1, -0.05], [1, -0.05], [1, 0.05], [-1, 0.05]], bands: [{ y0: -1.5, y1: 0 }, { y0: 0, y1: 1.5 }] },
      at: { pos: [0, 0, 0], rot: [0, 0, 90] },
      material: 'm-left',
      materials: { 'band.0': 'm-right', 'band.1': 'm-left' },
    },
  }, { target: [0.5 / PX_PER_M, 0, 0] });
}

function twoLayers(evidence: string): JsonObject {
  return scene(evidence, 'two see-through layers', {
    'm-white': unlit([1, 1, 1]),
    'seat-front': box([2, 2, 0.01], [-0.5, 0.5, 1], { name: 'Seat', material: 'm-white', adjust: { opacity: 0.25 } }),
    'seat-back': box([2, 2, 0.01], [0.5, -0.5, 0], { name: 'Seat', material: 'm-white', adjust: { opacity: 0.5 } }),
  });
}

const SCENES = [
  { name: 'split', doc: splitPlane, mattes: [{ name: 'left', material: 'm-left' }, { name: 'right', material: 'm-right' }, { name: 'plane', items: ['plane'] }], probes: [[30, 32], [31, 32], [32, 32]] },
  { name: 'layers', doc: twoLayers, mattes: [{ name: 'front', items: ['seat-front'] }, { name: 'back', items: ['seat-back'] }], probes: [[16, 16], [32, 32], [46, 46]] },
];

function exportAll(bin: string, side: string): Record<string, string> {
  const dir = join(OUT, side);
  mkdirSync(dir, { recursive: true });
  const files: Record<string, string> = {};
  for (const s of SCENES) {
    const out = join(dir, `${s.name}.exr`);
    const calls = [present(DOC.a, s.doc(join(dir, 'evidence'))), exrExport(DOC.a, out, { mattes: s.mattes })];
    const run = spawnSync(bin, ['run'], { cwd: dir, input: `${JSON.stringify(scenario(join(dir, 'evidence'), calls))}\n`, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 1_800_000, killSignal: 'SIGKILL' });
    expect(run.status, `${side} deep-show run: ${(run.stderr ?? '').slice(-800)}`).toBe(0);
    const reply = (JSON.parse(run.stdout.split('\n')[0]!) as { replies: JsonObject[] }).replies[1]!;
    expect(reply['outcome'], `${side} ${s.name}: ${JSON.stringify(reply).slice(0, 800)}`).toBe('exported');
    files[s.name] = out;
  }
  return files;
}

it('draws the exr mattes of the split plane and the two see-through layers, on the base and on this branch', () => {
  expect(BASE_BIN, 'DEEP_1783_BASE_BIN names the base build of deep-show').toBeTruthy();
  const base = exportAll(BASE_BIN!, 'base');
  const branch = exportAll(buildShow(), 'branch');
  const rows = SCENES.flatMap((s) => [
    { label: `${s.name}: base`, path: base[s.name]!, mattes: s.mattes.map((m) => m.name), probes: s.probes },
    { label: `${s.name}: branch`, path: branch[s.name]!, mattes: s.mattes.map((m) => m.name), probes: s.probes },
  ]);
  const spec = join(OUT, 'spec.json');
  writeFileSync(spec, JSON.stringify({ out: join(OUT, 'exr-mattes.png'), rows }));
  const drawn = spawnSync(python(), ['-I', join(HERE, 'draw.py'), spec], { encoding: 'utf8', maxBuffer: 1 << 26 });
  expect(drawn.status, drawn.stderr.slice(-1500)).toBe(0);
  const readings = { load: loadavg().map((l) => Number(l.toFixed(2))), rows: JSON.parse(drawn.stdout) as JsonObject[] };
  writeFileSync(join(OUT, 'exr-mattes.json'), `${JSON.stringify(readings, null, 2)}\n`);
}, 3_600_000);
