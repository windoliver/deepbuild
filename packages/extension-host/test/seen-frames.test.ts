import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import type { CheckSpec } from '@deepbuild/conformance';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import { openExtensionHost, openTrust, type HttpRequest } from '../src/index.js';
import { cleanup, closing, pkgOf, temp } from './package.js';

afterAll(cleanup);

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const DRAWN = createHash('sha256').update(Buffer.from(PNG, 'base64')).digest('hex');
const UNDRAWN = 'b'.repeat(64);

it('a frame a check\'s play drew goes to the model it asks and to the evidence store, never to the check, and a hash no play drew is refused', async () => {
  const dir = temp();
  mkdirSync(join(dir, 'home'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: Date.now });
  closing.push(record, supervisor);
  const sent: HttpRequest[] = [];
  const h = await openExtensionHost({
    record, supervisor, evidence, trust: await openTrust({ record, now: Date.now }), home: join(dir, 'home'), now: Date.now, release: [],
    replica: async (call) => ({ ok: true, piece: call.piece, track: 'a'.repeat(64), entries: [], values: {}, seen: [{ step: 0, sha256: DRAWN, size: [1, 1], machine: { gpu: 'a planted GPU' }, png: PNG }] }),
    http: async (request) => { sent.push(request); return { status: 200, headers: {}, body: '[0, 0, 0]' }; },
  });
  closing.push(h);
  await h.ready();
  const kind = 'ext.viewer.run';
  const code = `export default function (deep: any): void {
  deep.registerCheck('${kind}', async (spec: any) => {
    const played = await deep.canvas.play(spec.play.piece, { seed: spec.play.seed, sees: [0] });
    const ask = (frame: string) => deep.source.ask('ext.viewer.model', { provider: 'stand-in@1', prompt: 'which row?', frame }).then((a: any) => a.body, (e: any) => String(e.message));
    const told = [JSON.stringify(played), await ask(played.seen[0].sha256), await ask('${UNDRAWN}')];
    return { outcome: 'failed', testsRun: 1, failures: told.map((message, i) => ({ test: String(i), file: '', line: 0, stack: null, assertion: false, message })), evidence: [], read: [], mask: null };
  });
}
`;
  const p = await h.install({
    from: pkgOf('test/viewer', code, { checks: [kind], sources: [{ name: 'ext.viewer.model', variant: 'model' }], requires: { preview: ['deep.canvas.play', 'deep.source.ask'] }, access: { words: ['canvas', 'hosts'] } }),
    builtBy: null, grant: { docs: ['doc_a'], hosts: [{ host: 'stand-in', quota: { calls: 9, per_ms: 60_000 } }] },
  });
  expect((await h.check(p)).passed, 'the package passes its conformance').toBe(true);
  expect((await h.load(p)).status).toBe('loaded');
  const ran = await h.runCheck(kind, { kind, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: { piece: 'doc_a@1', seed: 7 } } as unknown as CheckSpec, { checkout: temp(), deadline: 30_000 });
  const [played, answered, refused] = ran.failures.map((f) => f.message);
  expect(JSON.parse(played!).seen).toEqual([{ step: 0, sha256: DRAWN, size: [1, 1], machine: { gpu: 'a planted GPU' } }]);
  expect(answered).toBe('[0, 0, 0]');
  expect(refused).toContain(`no play of the running check drew the frame ${UNDRAWN}`);
  expect(sent.map((r) => JSON.parse(r.body!) as unknown)).toEqual([{ prompt: 'which row?', frame: { media_type: 'image/png', data: PNG } }]);
  const stored = (await record.read({ after: 0, limit: 10_000 })).filter((e) => e.kind === 'evidence.stored').map((e) => e.data as { sha256: string; kind: string });
  expect(stored).toEqual([expect.objectContaining({ sha256: DRAWN, kind: 'frame' })]);
}, 60_000);
