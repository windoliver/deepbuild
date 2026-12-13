import { createHash } from 'node:crypto';

export const docId = (n) => `01JC32${String(n).padStart(20, '0')}`;
export const sessionId = (i) => {
  const h = createHash('sha256').update(`ds3222:session-${i}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
export const d2Of = (i) => docId(2 * i + 1);
export const d3Of = (i) => docId(2 * i + 2);

const rect = (id, name, box, order, role = 'muted') => ({ id, kind: 'rect@1', name, order, params: { box, paint: { fill: { role } } } });
const label = (id, name, text, pos, order) => ({ id, kind: 'text@1', name, order, params: { text, font: 'body', size: 13, box: { w: 160, h: 20 } }, at: { pos: [pos[0], pos[1], 0] } });
export const SIZE_2D = [320, 200];
export const SIZE_3D = [320, 240];
export const figure = (w) => ({
  format: 1, profile: 'board', title: 'Release readiness', description: 'Release readiness, drawn by a #3222 scripted session through deep_show.', size: SIZE_2D,
  items: Object.fromEntries([
    rect('back', 'Backdrop', [0, 0, 320, 200], 'a0', 'ground'),
    rect('bar-build', 'Build bar', [16, 60, w, 16], 'a1'),
    rect('bar-tests', 'Tests bar', [16, 90, 180, 16], 'a2'),
    rect('bar-docs', 'Docs bar', [16, 120, 120, 16], 'a3'),
    label('title', 'Title', 'Release readiness', [16, 20], 'a4'),
    label('caption', 'Caption', 'Ready for review', [16, 160], 'a5'),
  ].map((i) => [i.id, i])),
});
export const box3d = (x) => ({
  format: 1, profile: 'scene', title: 'A box under a badge', description: 'A #3222 scripted session\'s 3D document: one box with a 2D badge over it.',
  size: SIZE_3D, camera: 'cam', transport: { span: '1s' }, requires: { modules: { scene3d: '^1' } },
  items: {
    cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 } },
    box: { id: 'box', name: 'box', order: 'a1', kind: 'mark.box@1', params: { size: [2, 2, 2], paint: { fill: { role: 'accent' } } }, at: { pos: [x, 0, 0] } },
    badge: { id: 'badge', name: 'badge', order: 'a2', kind: 'rect@1', params: { box: [40, 30, 100, 60], paint: { fill: { role: 'ink' } } } },
  },
});

const ROTATION = [['2d', 'patch'], ['2d', 'check'], ['2d', 'render_back_2d'], ['3d', 'revision'], ['3d', 'render_back_3d'], ['2d', 'revision']];

export function sessionsWorld(n) {
  const sessions = {}, docs = {};
  for (let i = 0; i < n; i++) {
    sessions[sessionId(i)] = { thread: sessionId(i), name: `Scripted session ${i}`, process: { pid: 0, start: 0 } };
    docs[d2Of(i)] = { panel: 'main', document: { ...figure(240), items: {} } };
    docs[d3Of(i)] = { panel: 'main' };
  }
  return { sessions, record: {}, panels: { main: { rect: [0, 0, 800, 600] } }, docs, packs: [] };
}

export const callsPerSession = (n) => 2 + ROTATION.length * Math.max(2, Math.ceil(20 / n));

export const show = (i, dim, fields) => ({ call: 'deep_show', session: sessionId(i), doc: dim === '2d' ? d2Of(i) : d3Of(i), t: '0s', size: dim === '2d' ? SIZE_2D : SIZE_3D, ...fields });
export const revisionOf = (i, dim, value) => show(i, dim, { include: ['issues', 'pixels'], document: dim === '2d' ? figure(value) : box3d(value) });
export const checkOf = (i, w) => show(i, '2d', { include: ['issues'], check: true, document: figure(w) });
export const patchOf = (i, n, base, w) => show(i, '2d', { include: ['issues'], patch: { patch: `01JC38P${String(n).padStart(19, '0')}`, doc: d2Of(i), base, reason: 'a #3222 scripted patch of one value', ops: [{ op: 'set', id: 'bar-build', path: 'items/bar-build/params/box', value: [16, 60, w, 16] }] } });
export const renderBackOf = (i, dim, rev) => ({ call: 'render_back', doc: dim === '2d' ? d2Of(i) : d3Of(i), t: 0, rev, size: dim === '2d' ? SIZE_2D : SIZE_3D, session: sessionId(i) });

function sessionCalls(i, n) {
  const rounds = Math.max(2, Math.ceil(20 / n));
  const calls = [{ dim: '2d', kind: 'revision', value: 240 }, { dim: '3d', kind: 'revision', value: 0 }];
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < ROTATION.length; k++) {
      const [dim, kind] = ROTATION[(k + i) % ROTATION.length];
      const w = 100 + ((r * 6 + k + i) % 140);
      calls.push({ dim, kind, value: dim === '2d' ? w : (w % 30) / 10 - 1.5 });
    }
  }
  return calls;
}

export async function playSessionsSideBySide(n, send) {
  await Promise.all(Array.from({ length: n }, async (_, i) => {
    const rev = new Map();
    let patches = 0;
    for (const c of sessionCalls(i, n)) {
      const doc = c.dim === '2d' ? d2Of(i) : d3Of(i);
      let call;
      if (c.kind === 'revision') call = revisionOf(i, c.dim, c.value);
      else if (c.kind === 'check') call = checkOf(i, c.value);
      else if (c.kind === 'patch') call = patchOf(i, i * 1000 + ++patches, rev.get(doc) ?? 1, c.value);
      else call = renderBackOf(i, c.dim, rev.get(doc) ?? 1);
      const answer = await send({ call });
      const reply = answer?.reply ?? {};
      if (typeof reply.rev === 'number' && reply.outcome !== 'refused') rev.set(doc, reply.rev);
    }
  }));
  for (let i = 0; i < n; i++) await send({ call: { call: 'revisions', doc: d2Of(i) } });
}
