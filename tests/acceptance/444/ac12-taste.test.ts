import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FRACTURE_PARAMS, castleWall, slitCutter } from './castle.ts';
import { bounds, glb, readGlb } from './fixtures/planted/mesh.mjs';
import { AC, LICENSE, PROCESSES, REPO, SESSION, SESSIONS, TIMEOUT, docId, hubOf, inconclusive, isObject, mustBeDone, putEvidence, runJob, runShow, sha256, show, showBin, tempDir, writeInput, type Line } from './helpers.ts';

const PICTURES = join(REPO, 'docs', 'evidence', '444');
const TASTE = join(REPO, 'tests', 'acceptance', '444', 'TASTE.json');
const NAMES = ['arrow-slits.png', 'fractured-wall.png'];
const SIZE = [640, 360];

function scene(title: string, assets: Line, items: Line[]): Line {
  const all = [
    { id: 'cam', kind: 'camera@1', params: { projection: 'perspective', position: [3, 1.8, 8], target: [3, 1.2, 0.25], fov: 45 } },
    { id: 'sky', kind: 'sky@1', params: { top: [0.45, 0.55, 0.7, 1], low: [0.75, 0.78, 0.8, 1], ambient_top: [0.4, 0.4, 0.45], ambient_low: [0.2, 0.2, 0.2] } },
    { id: 'sun', kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1] }, at: { rot: [-40, 25, 0] } },
    ...items,
  ];
  return {
    format: 1, profile: 'scene', title, description: `${title}: the #444 check run's picture of a job's output, drawn by render-back.`, size: SIZE, camera: 'cam', transport: { span: '1s' },
    requires: { modules: { scene3d: '^1' } }, assets,
    items: Object.fromEntries(all.map((it, k) => [it.id, { name: it.id, order: `a${String(k).padStart(3, '0')}`, ...it }])),
  };
}

function picture(bin: string, title: string, files: Buffer[], items: (shas: string[]) => Line[], n: number): Buffer {
  const evidence = tempDir();
  const shas = files.map((f) => putEvidence(evidence, f));
  const assets = Object.fromEntries(shas.map((s, i) => [`mesh${i}`, { sha256: s, kind: 'mesh', license: LICENSE }]));
  const doc = docId(20 + n);
  const [reply] = runShow(bin, {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, SIZE[0], SIZE[1]] } }, docs: { [doc]: { panel: 'p1' } },
    calls: [{ call: 'deep_show', session: SESSION, doc, document: scene(title, assets, items(shas)), include: ['issues', 'pixels'], size: SIZE }],
  }, `render-back of ${title}`);
  if (/unsupported_platform|gpu_unavailable|no_device/.test(JSON.stringify(reply))) inconclusive(`render-back could not draw ${title} on this machine: ${show(reply, 300)}`);
  expect(reply!.outcome, `render-back of ${title} is presented: ${show(reply, 1200)}`).toBe('presented');
  const snap = Array.isArray(reply!.snapshots) && isObject(reply!.snapshots[0]) ? String(reply!.snapshots[0].sha256) : '';
  const path = join(evidence, snap.slice(0, 2), snap.slice(2));
  expect(snap.length === 64 && existsSync(path), `render-back of ${title} keeps its snapshot in the evidence store: ${show(reply!.snapshots, 300)}`).toBe(true);
  return readFileSync(path);
}

describe(`${AC[12]} the screenshots of the castle's arrow slits and the fractured wall and the one taste call on them`, () => {
  it(`${AC[12]} the check run draws both outputs through render-back into docs/evidence/444, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const hub = await hubOf(['boolean', 'fracture']);
    const bin = await showBin();
    const wall = writeInput(hub, 'wall.glb', glb([castleWall()]));
    const slits = writeInput(hub, 'slits.glb', glb([slitCutter()]));
    const cut = await mustBeDone(hub, await runJob(hub, 'boolean', { base: wall.sha, ops: [{ op: 'difference', with: slits.sha }] }, [{ name: 'base', path: wall.path }, { name: 'with', path: slits.path }]), 'the castle wall cut by its arrow slits', ['mesh']);
    const broken = await mustBeDone(hub, await runJob(hub, 'fracture', FRACTURE_PARAMS, [{ name: 'mesh', path: wall.path }]), 'the fractured castle wall', ['pieces', 'fracture', 'source']);
    const pieces = readGlb(broken.files.pieces!);
    const centre = [3, 1.3, 0.25];
    const slitsPng = picture(bin, 'The castle wall with its arrow slits', [cut.files.mesh!], ([s]) => [{ id: 'wall', kind: 'mesh.asset@1', params: { sha256: s, node: { scene: 0 } }, at: { pos: [0, 0, 0] } }], 1);
    const brokenPng = picture(bin, 'The fractured castle wall', [broken.files.pieces!], ([s]) => pieces.map((p, i) => {
      const b = bounds(p.positions);
      const mid = b.min.map((v, k) => (v + b.max[k]!) / 2);
      return { id: `piece${i}`, kind: 'mesh.asset@1', params: { sha256: s, node: i }, at: { pos: mid.map((v, k) => (v - centre[k]!) * 0.15) } };
    }), 2);
    mkdirSync(PICTURES, { recursive: true });
    writeFileSync(join(PICTURES, NAMES[0]!), slitsPng);
    writeFileSync(join(PICTURES, NAMES[1]!), brokenPng);

    const hashes = Object.fromEntries(NAMES.map((f) => [f, sha256(readFileSync(join(PICTURES, f)))]));
    const listed = NAMES.map((f) => `  ${join('docs', 'evidence', '444', f)}  ${hashes[f]}`).join('\n');
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/444/TASTE.json (README: The taste call)`);
    let call: unknown;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')); } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as Line;
    expect(c.issue, 'TASTE.json: issue').toBe(444);
    expect(c.criterion, 'TASTE.json: criterion').toBe('#444.3b4dca3f');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c.verdict);
    expect(typeof c.who === 'string' && c.who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c.when === 'string' && !Number.isNaN(Date.parse(c.when)), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    expect(isObject(c.screenshots) && Object.keys(c.screenshots).sort().join(), 'TASTE.json names the two pictures').toBe([...NAMES].sort().join());
    const other = NAMES.filter((f) => c.screenshots[f] !== hashes[f]);
    if (other.length) inconclusive(`the recorded call (${String(c.who)}, ${String(c.when)}) was made on other pictures: ${other.map((f) => `${f} recorded ${String(c.screenshots[f])}, this run ${hashes[f]}`).join('; ')}`);
    if (c.verdict === 'looks_wrong') expect.fail(`the taste call (${String(c.who)}, ${String(c.when)}) says they don't look right${typeof c.note === 'string' ? `: ${c.note}` : ''}`);
  }, TIMEOUT);
});
