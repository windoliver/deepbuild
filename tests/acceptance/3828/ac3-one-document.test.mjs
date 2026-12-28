import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { closeEveryCore, oneLineAtATime, openCore, setWorld } from './core.mjs';
import { patchRevisions } from './judge.mjs';
import { figure, sessionId, SIZE_2D } from './script.mjs';

const WRITERS = 16;
const PATCHES_EACH = 3;
const DOC = `01JC38D${'1'.padStart(19, '0')}`;

const sharedWorld = () => ({
  sessions: Object.fromEntries(Array.from({ length: WRITERS }, (_, i) => [sessionId(i), { thread: sessionId(i), name: `Scripted session ${i}`, process: { pid: 0, start: 0 } }])),
  record: {},
  panels: { main: { rect: [0, 0, 800, 600] } },
  docs: { [DOC]: { panel: 'main', document: { ...figure(240), items: {} } } },
  packs: [],
});

const patchBy = (i, k) => ({
  call: 'deep_show', session: sessionId(i), doc: DOC, t: '0s', size: SIZE_2D, include: ['issues'],
  patch: {
    patch: `01JC38W${String(i * 100 + k).padStart(19, '0')}`, doc: DOC, base: 0, reason: 'one of sixteen writers\' interleaved patches',
    ops: [{ op: 'create', item: { id: `w${i}-${k}`, kind: 'rect@1', name: `Writer ${i} mark ${k}`, order: 'a5', params: { box: [10 * i, 30 * k, 8, 8], paint: { fill: { role: 'ink' } } } } }],
  },
});

after(closeEveryCore);

test('#3828.8efd78d9 #3828.67966057 sixteen writers\' interleaved patches to one document, sent at once, each get the revision number and revision hash the same calls get played one at a time', { timeout: 20 * 60_000 }, async () => {
  const core = openCore();
  await setWorld(core, sharedWorld());
  const sent = [];
  for (let k = 0; k < PATCHES_EACH; k++) for (let i = 0; i < WRITERS; i++) sent.push(core.send({ call: patchBy(i, k) }));
  await Promise.all(sent);
  await core.send({ call: { call: 'revisions', doc: DOC } });
  await core.close();

  const reference = await oneLineAtATime(core.written);
  const want = patchRevisions(core.written, reference);
  const applied = [...want.values()].filter((p) => typeof p.rev === 'number' && typeof p.hash === 'string');
  if (applied.length !== WRITERS * PATCHES_EACH) throw Error(`BLOCKED: fed one line at a time, the canvas core gave ${applied.length} of the ${WRITERS * PATCHES_EACH} patches a revision number and a revision row with a hash: ${JSON.stringify([...want.values()].find((p) => !applied.includes(p)))}`);
  const got = patchRevisions(core.written, core.answers);
  for (const [id, w] of want) {
    const g = got.get(id);
    assert.deepEqual({ rev: g.rev, hash: g.hash }, { rev: w.rev, hash: w.hash }, `patch ${w.patch} by writer ${w.writer.slice(0, 8)} (line ${id}): sent with the others at once it got revision ${g.rev} with hash ${g.hash} (outcome ${g.outcome}); played one at a time, revision ${w.rev} with hash ${w.hash}`);
  }
});
