import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DOC, FIXTURE_3D, PANEL, cleanupAll, isObject, proof, PROOF_DIR, runWindow, showRevisions, useApp, type JsonObject, type RevisionsShown } from './v896-helpers.ts';

const app = useApp();
const COLS = 60, ROWS = 45;
const id = (i: number): string => `r${String(i).padStart(5, '0')}`;
function board(moved: boolean): JsonObject {
  const items: JsonObject = {};
  for (let i = 0; i < COLS * ROWS; i++) {
    items[id(i)] = { id: id(i), kind: 'rect@1', name: id(i), order: `b${String(i).padStart(5, '0')}`,
      params: { box: [0, 0, 6, 5], paint: { fill: { role: i % 3 === 0 ? 'accent' : 'muted' } } }, at: { pos: [(i % COLS) * 8, Math.floor(i / COLS) * 8, 0] } };
  }
  if (moved) {
    const one = items[id(1234)] as JsonObject;
    one['at'] = { pos: [200, 150, 0] };
    one['params'] = { box: [0, 0, 60, 40], paint: { fill: { role: 'ink' } } };
  }
  return { format: 1, profile: 'board', title: 'i896v board', description: `A board of ${COLS * ROWS} rects; revision 2 changes one item.`, size: [PANEL[2], PANEL[3]], items };
}
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
function find(dir: string, name: string): string | undefined {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) { const f = find(p, name); if (f) return f; } else if (e.startsWith(name)) return p;
  }
  return undefined;
}
const SVG = readFileSync(new URL('../505/fixtures/pythagoras.svg', import.meta.url));
function formula(progress: number): JsonObject {
  return { format: 1, profile: 'figure', title: 'a squared plus b squared equals c squared', description: 'The #505 formula, its write-on held at a progress.', size: [PANEL[2], PANEL[3]],
    requires: { modules: { marks2d: '^1', vector: '^1' } },
    items: {
      formula: { id: 'formula', kind: 'vector@1', name: 'Pythagorean identity', role: 'part', order: 'a0', at: { pos: [-10, 100, 0] },
        params: { src: sha(SVG), size: [500, 100], colors: { currentColor: 'ink' }, alt: 'a squared plus b squared equals c squared', write_on: { progress, order: 'term' } } },
      under: { id: 'under', kind: 'rect@1', name: 'under', order: 'a1', params: { box: [0, 0, 440, 6], paint: { fill: { role: 'accent' } } }, at: { pos: [20, 230, 0] } },
    } };
}
let written: RevisionsShown | undefined;
let writtenError = '';
let boards: RevisionsShown | undefined;
let scene: RevisionsShown | undefined;
let error = '';
beforeAll(async () => {
  mkdirSync(PROOF_DIR, { recursive: true });
  const files = [false, true].map((m, k) => { const f = join(PROOF_DIR, `v896-board-rev${k + 1}.json`); writeFileSync(f, JSON.stringify(board(m))); return f; });
  try { boards = await showRevisions(files); scene = await showRevisions([FIXTURE_3D]); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  try {
    const docs = [0.5, 1].map((p, k) => { const f = join(PROOF_DIR, `v896-formula-rev${k + 1}.json`); writeFileSync(f, JSON.stringify(formula(p))); return f; });
    written = await showRevisions(docs, [SVG], ['--snap', '--include', 'pixels']);
  } catch (e) { writtenError = e instanceof Error ? e.message : String(e); }
}, 3_600_000);
afterAll(cleanupAll, 120_000);

function shots(label: string, s: RevisionsShown, switchMs: number[], captureMs: number[], runMs: number): number {
  for (const r of s.replies) expect(r['outcome'], JSON.stringify(r).slice(0, 1500)).toBe('presented');
  const ours = s.drawn.filter((p): p is JsonObject => isObject(p) && String(p['doc']).toLowerCase() === DOC.toLowerCase());
  proof(`v896-${label}-presented.json`, ours);
  expect(ours.length, `${label}: revisions presented: ${ours.map((p) => p['rev'])}`).toBe(switchMs.length);
  const out = join(s.home, 'captures');
  mkdirSync(out, { recursive: true });
  const scenario: JsonObject = { evidence: s.evidence, window: [PANEL[2], PANEL[3]], decode_ms: 0, run_ms: runMs,
    revisions: ours.map((p, k) => ({ at_ms: switchMs[k]!, presented: p })), capture_ms: captureMs, out };
  const report = runWindow(app(), s.home, scenario, runMs + 180_000);
  proof(`v896-${label}-report.json`, report);
  const handed = report['handed'] as JsonObject[];
  const frames = report['frames'] as JsonObject[];
  let n = 0;
  for (const f of frames) {
    for (const pic of (Array.isArray(f['pictures']) ? f['pictures'] : []) as string[]) {
      const name = `v896-${label}-hub-picture-${pic.slice(0, 12)}.png`;
      const from = find(s.evidence, pic);
      if (from && !existsSync(join(PROOF_DIR, name))) { copyFileSync(from, join(PROOF_DIR, name)); console.log(`PROOF i896v ${name} sha256 ${sha(readFileSync(from))} first painted in frame ${f['frame']} at ${Number(f['at_ms']).toFixed(0)} ms`); }
    }
    if (typeof f['capture'] !== 'string') continue;
    const at = Number(f['at_ms']);
    const rev = [...handed].reverse().find((h) => Number(h['frame']) <= Number(f['frame']))?.['rev'];
    const name = `v896-${label}-window-rev${rev}-at${String(Math.round(at)).padStart(5, '0')}.png`;
    copyFileSync(f['capture'], join(PROOF_DIR, name));
    console.log(`PROOF i896v ${name} frame ${f['frame']} sha256 ${sha(readFileSync(f['capture']))}`);
    n += 1;
  }
  console.log(`PROOF i896v ${label}: ${frames.length} frames, ${n} of ${captureMs.length} captures landed, handed ${JSON.stringify(handed)}`);
  return n;
}
const every = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, k) => from + k * step);

describe('i896u visual check of the present-scan fix in the real app window', () => {
  it('a 2,700-item board, then one item of it changed', () => {
    expect(error).toBe('');
    expect(shots('board', boards!, [0, 6_000], [...every(2_000, 5_000, 500), ...every(8_000, 11_000, 500)], 12_000)).toBeGreaterThanOrEqual(2);
  }, 300_000);
  it('a formula half written on, then whole', () => {
    expect(writtenError).toBe('');
    proof('v896-formula-replies.json', written!.replies);
    written!.replies.forEach((r, k) => {
      const snaps = (Array.isArray(r['snapshots']) ? r['snapshots'] : []) as JsonObject[];
      expect(snaps.length, `revision ${k + 1}: a snapshot: ${JSON.stringify(r).slice(0, 800)}`).toBeGreaterThan(0);
      snaps.forEach((s, i) => {
        const h = String(s['sha256']);
        const name = `v896-formula-hub-snapshot-rev${k + 1}${i ? `-${i}` : ''}.png`;
        copyFileSync(join(written!.evidence, h.slice(0, 2), h.slice(2)), join(PROOF_DIR, name));
        console.log(`PROOF i896u ${name} sha256 ${h} ${s['w']}x${s['h']}`);
      });
    });
    expect(shots('formula', written!, [0, 6_000], [...every(2_000, 5_000, 500), ...every(8_000, 11_000, 500)], 12_000)).toBeGreaterThanOrEqual(2);
  }, 300_000);
  it('the 3D sliding-box fixture', () => {
    expect(error).toBe('');
    expect(shots('scene', scene!, [0], every(3_000, 9_000, 1_000), 10_000)).toBeGreaterThanOrEqual(1);
  }, 300_000);
});
