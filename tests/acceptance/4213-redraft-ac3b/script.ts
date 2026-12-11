import { createHash } from 'node:crypto';
import type { JsonObject } from './core.ts';

const SESSIONS = 16;
const docId = (n: number): string => `01JC32${String(n).padStart(20, '0')}`;
const sessionId = (i: number): string => {
  const h = createHash('sha256').update(`ds3222:session-${i}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const d2Of = (i: number): string => docId(2 * i + 1);
const d3Of = (i: number): string => docId(2 * i + 2);

const SIZE_2D = [320, 200];
const SIZE_3D = [320, 240];
const rect = (id: string, name: string, box: number[], order: string, role = 'muted'): JsonObject => ({ id, kind: 'rect@1', name, order, params: { box, paint: { fill: { role } } } });
const label = (id: string, name: string, text: string, pos: number[], order: string): JsonObject => ({ id, kind: 'text@1', name, order, params: { text, font: 'body', size: 13, box: { w: 160, h: 20 } }, at: { pos: [pos[0]!, pos[1]!, 0] } });

const figure = (w: number): JsonObject => ({
  format: 1, profile: 'board', title: 'Release readiness', description: 'Release readiness, drawn by a #3222 scripted session through deep_show.', size: SIZE_2D,
  items: Object.fromEntries([
    rect('back', 'Backdrop', [0, 0, 320, 200], 'a0', 'ground'),
    rect('bar-build', 'Build bar', [16, 60, w, 16], 'a1'),
    rect('bar-tests', 'Tests bar', [16, 90, 180, 16], 'a2'),
    rect('bar-docs', 'Docs bar', [16, 120, 120, 16], 'a3'),
    label('title', 'Title', 'Release readiness', [16, 20], 'a4'),
    label('caption', 'Caption', 'Ready for review', [16, 160], 'a5'),
  ].map((item) => [String(item['id']), item])),
});

const box3d = (x: number): JsonObject => ({
  format: 1, profile: 'scene', title: 'A box under a badge', description: 'A #3222 scripted session\'s 3D document: one box with a 2D badge over it.',
  size: SIZE_3D, camera: 'cam', transport: { span: '1s' }, requires: { modules: { scene3d: '^1' } },
  items: {
    cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 } },
    box: { id: 'box', name: 'box', order: 'a1', kind: 'mark.box@1', params: { size: [2, 2, 2], paint: { fill: { role: 'accent' } } }, at: { pos: [x, 0, 0] } },
    badge: { id: 'badge', name: 'badge', order: 'a2', kind: 'rect@1', params: { box: [40, 30, 100, 60], paint: { fill: { role: 'ink' } } } },
  },
});

type Dim = '2d' | '3d';
type Kind = 'revision' | 'patch' | 'check' | 'render_back_2d' | 'render_back_3d';
const ROTATION: [Dim, Kind][] = [['2d', 'patch'], ['2d', 'check'], ['2d', 'render_back_2d'], ['3d', 'revision'], ['3d', 'render_back_3d'], ['2d', 'revision']];

interface Step { i: number; k: number; at: number; dim: Dim; kind: Kind; value: number }

function harnessWorld(seeded: boolean): JsonObject {
  const sessions: JsonObject = {};
  const docs: JsonObject = {};
  for (let i = 0; i < SESSIONS; i++) {
    sessions[sessionId(i)] = { thread: sessionId(i), name: `Scripted session ${i}`, process: { pid: 0, start: 0 } };
    docs[d2Of(i)] = seeded ? { panel: 'main', document: { ...figure(240), items: {} } } : { panel: 'main' };
    docs[d3Of(i)] = { panel: 'main' };
  }
  return { sessions, record: {}, panels: { main: { rect: [0, 0, 800, 600] } }, docs };
}

function steps(): Step[] {
  const rounds = Math.max(2, Math.ceil(20 / SESSIONS));
  const all: Step[] = [];
  for (let i = 0; i < SESSIONS; i++) {
    all.push({ i, k: 0, at: 0, dim: '2d', kind: 'revision', value: 240 }, { i, k: 1, at: 0, dim: '3d', kind: 'revision', value: 0 });
    let seed = i * 7919 + 1;
    let at = 0;
    let k = 2;
    const gap = (): number => { seed = (seed * 48271) % 2147483647; return seed % 251; };
    for (let r = 0; r < rounds; r++) {
      for (let j = 0; j < ROTATION.length; j++) {
        const [dim, kind] = ROTATION[(j + i) % ROTATION.length]!;
        const w = 100 + ((r * 6 + j + i) % 140);
        at += gap();
        all.push({ i, k: k++, at, dim, kind, value: dim === '2d' ? w : (w % 30) / 10 - 1.5 });
      }
    }
  }
  return all.sort((a, b) => a.at - b.at || a.k - b.k || a.i - b.i);
}

export async function playSixteenSessions(send: (line: JsonObject) => Promise<JsonObject>, seeded: boolean): Promise<Record<string, number>> {
  const rev = new Map<string, number>();
  const sent: Record<string, number> = {};
  let patches = 0;
  await send({ world: harnessWorld(seeded) });
  for (const s of steps()) {
    const session = sessionId(s.i);
    const doc = s.dim === '2d' ? d2Of(s.i) : d3Of(s.i);
    const size = s.dim === '2d' ? SIZE_2D : SIZE_3D;
    const show = (fields: JsonObject): JsonObject => ({ call: 'deep_show', session, doc, t: '0s', size, ...fields });
    let call: JsonObject;
    if (s.kind === 'revision') call = show({ include: ['issues', 'pixels'], document: s.dim === '2d' ? figure(s.value) : box3d(s.value) });
    else if (s.kind === 'check') call = show({ include: ['issues'], check: true, document: figure(s.value) });
    else if (s.kind === 'patch') {
      const patch = { patch: `01JC32P${String(++patches).padStart(19, '0')}`, doc, base: rev.get(doc) ?? 1, reason: 'a #3222 scripted patch of one value', ops: [{ op: 'set', id: 'bar-build', path: 'items/bar-build/params/box', value: [16, 60, s.value, 16] }] };
      call = show({ include: ['issues'], patch });
    } else call = { call: 'render_back', session, doc, t: 0, rev: rev.get(doc) ?? 1, size };
    const answer = await send({ call });
    const reply = answer['reply'];
    if (reply && typeof reply === 'object' && !Array.isArray(reply) && typeof reply['rev'] === 'number' && reply['outcome'] !== 'refused') rev.set(doc, reply['rev']);
    sent[s.kind] = (sent[s.kind] ?? 0) + 1;
  }
  return sent;
}
