import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BREP, INCH_CUBE, sha256, step } from './cad.ts';
import { AC, REPO, TIMEOUT, binary, proof, show, tempDir, type Line } from './helpers.ts';

const ITEM = 'part';
const LOOK = JSON.parse(readFileSync(new URL('./fixtures/look-3d.json', import.meta.url), 'utf8')) as Line;

function view3d(bin: string, bytes: Buffer, name: string): { reply: Line; drawn: string[] } {
  const dir = tempDir();
  const out = join(dir, 'out');
  const sha = sha256(bytes);
  const asset = join(dir, name);
  writeFileSync(asset, bytes);
  const doc = join(dir, 'doc.json');
  writeFileSync(doc, JSON.stringify({
    format: 1, id: 'cad-in-a-document', profile: 'scene', title: 'A CAD file in a document', description: `A document whose mesh asset names ${name} directly.`, size: [64, 64], camera: 'cam',
    transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-469', title: 'Main', order: 'a0' } },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a00000', layer: 'main', kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: 8 } },
      [ITEM]: { id: ITEM, name: ITEM, order: 'a00001', layer: 'main', kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    },
  }));
  const call = { call: 'view3d', frames: 1, capture: [0], doc, look: LOOK, size: [64, 64], targets: [], assets: { [sha]: asset }, imports: true, receipt: true };
  const ran = spawnSync(bin, ['run', '--backend', 'noop'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const answer = JSON.parse(String(ran.stdout ?? '').split('\n').find((l) => l !== '') ?? '{}') as Line;
  expect(ran.status === 0 && answer.ok === true && Array.isArray(answer.replies), `deep-gpu run answers the view3d call: exit ${ran.status}, ${show(answer, 1200)} ${String(ran.stderr ?? '').slice(-1200)}`).toBe(true);
  let drawn: string[] = [];
  try { drawn = readdirSync(out).filter((f) => f.endsWith('.png')); } catch { drawn = []; }
  return { reply: answer.replies[0] as Line, drawn };
}

function documentProblems(reply: Line, drawn: string[], what: string): string[] {
  const text = JSON.stringify(reply);
  const problems: string[] = [];
  const codes = [reply?.code, ...(Array.isArray(reply?.issues) ? (reply.issues as Line[]).map((i) => i?.code) : [])].filter((c) => typeof c === 'string');
  if ((Array.isArray(reply?.frames) && reply.frames.length) || drawn.length) problems.push(`${what}: drew ${drawn.length} frames, tessellating the CAD file while drawing`);
  if (!codes.length) problems.push(`${what}: is not refused: ${text.slice(0, 600)}`);
  if (!text.includes(`items/${ITEM}/params/sha256`)) problems.push(`${what}: the refusal doesn't name the item at items/${ITEM}/params/sha256: ${text.slice(0, 600)}`);
  if (!/tessellate/.test(text)) problems.push(`${what}: the refusal doesn't point to the tessellate job: ${text.slice(0, 600)}`);
  return problems;
}

describe(`${AC[5]} A document that names a STEP file or a B-rep directly is refused naming the item, and nothing tessellates while drawing, checked by a fixture that tries`, () => {
  it(`${AC[5]} a scene whose mesh.asset@1 names a STEP file, then an Open CASCADE .brep, by hash is refused at items/${ITEM}/params/sha256, pointing to the tessellate job, and draws no frame`, async () => {
    const bin = await binary('deep-gpu');
    const seen: Record<string, unknown> = {};
    for (const [name, bytes] of [['cube.stp', step(INCH_CUBE)], ['cube.brep', BREP]] as const) {
      const { reply, drawn } = view3d(bin, bytes, name);
      seen[name] = { reply, drawn };
      expect(documentProblems(reply, drawn, `the document naming ${name}`)).toEqual([]);
    }
    proof('ac5-document.json', seen);
  }, TIMEOUT);

  it(`${AC[5]} the judge fails a canvas that draws the STEP file's frame and one that refuses it as a bad glTF without pointing to the tessellate job`, () => {
    expect(documentProblems({ frames: [{ frame: 0 }] }, ['frame-0.png'], 'a canvas that tessellates while drawing').some((p) => p.includes('drew 1 frames'))).toBe(true);
    expect(documentProblems({ code: 'out_of_range', reason: `items/${ITEM}/params/sha256: not a glTF binary` }, [], 'a canvas that reads the STEP file as a bad glTF').some((p) => p.includes('tessellate job'))).toBe(true);
  });
});
