import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, ulid } from '@deepbuild/record';
import { retain } from '../packages/hub/dist/retention.js';
const DAY = 86400000, REVISIONS = 1000, DOC = 'doc:01JB1790D00000000000000031';
for (const kib of [20, 200]) {
  const dir = mkdtempSync(join(tmpdir(), 'pass-time-'));
  let at = Date.UTC(2026, 11, 22);
  const now = () => ++at;
  const store = await openEvidenceStore({ root: join(dir, 'evidence'), now });
  const record = await openRecord({ path: join(dir, 'record.db'), now, evidence: store });
  const put = async (text, kind = 'file') => {
    const r = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: Buffer.from(text), kind, source: 'reading', redaction: 'complete', license: { name: 'session', allows: [] } });
    if (r.status !== 'stored') throw Error(r.reason);
    return r.evidence.sha256;
  };
  const assets = [];
  for (let i = 0; i < 100; i++) assets.push(await put('asset ' + i));
  for (let rev = 1; rev <= REVISIONS; rev++) {
    const named = Object.fromEntries(assets.map((sha256, i) => ['a' + i, { sha256 }]));
    const hash = await put(JSON.stringify({ assets: named, rev, items: 'x'.repeat(kib * 1024 - 8000) }), 'canvas.revision');
    await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 2, id: ulid(now()), kind: 'doc.patched', subject: DOC, ts: now(), evidence: [hash],
      data: { doc: DOC, rev, patch: null, writer: 'you', achieved: { created: {}, updated: 0, deleted: {}, unchanged: false }, hash, layer: 'you-000000000001', thread: null } });
  }
  const unnamed = await put('a file nothing names');
  const pass = async () => {
    const removed = [], began = performance.now();
    await retain({ raw: (q, v) => record.raw(q, v), store, checkouts: { prune: async () => ({ removed: [] }) }, cited: async () => new Set(), keepNothing: false, removed: async (s) => void removed.push(s) });
    return { ms: Math.round(performance.now() - began), removed };
  };
  const young = await pass();
  at += 31 * DAY;
  const [first, again] = [await pass(), await pass()];
  if (young.removed.length || again.removed.length || first.removed.join() !== unnamed) throw Error('the pass removed what it should keep: ' + JSON.stringify([young, first, again]).slice(0, 500));
  console.log(JSON.stringify({ reading: 'retention pass', revisions: REVISIONS, kib_each: kib, assets: assets.length, nothing_due_ms: young.ms, due_ms: first.ms, due_again_ms: again.ms, load: loadavg()[0] }));
  await record.close();
  rmSync(dir, { recursive: true, force: true });
}
