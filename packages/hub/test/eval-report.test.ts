// #2495: the writer route is authenticated, stores the exact bytes once, and never silently accepts a bad report.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openEvidenceStore } from '@deepbuild/evidence';
import { client, withHub } from './hub.js';

it('stores exact report bytes, deduplicates by hash, and refuses malformed or non-CLI writes', async () => {
  await withHub(async (root) => {
    const socket = join(root, 'hub.sock');
    const cli = await client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
    const report = '{\n  "plan": {"id":"transport"}, "runs": []\n}\n';
    const hash = createHash('sha256').update(report).digest('hex');
    for (let i = 0; i < 2; i++) {
      expect(await cli('eval.report', { report })).toMatchObject({ handle: `ev:${hash}` });
    }
    const store = await openEvidenceStore({ root: join(root, 'evidence'), readOnly: true });
    expect(await store.get(hash)).toMatchObject({ sha256: hash, kind: 'replay', source: 'config-eval' });
    expect(Buffer.from(await store.read(hash)).toString('utf8')).toBe(report);
    for (const invalid of [null, '{}', '{', '{"plan":[],"runs":[]}', '{"plan":{},"runs":{}}']) {
      await expect(cli('eval.report', { report: invalid })).rejects.toThrow('"code":"type"');
    }
    const app = await client(socket, readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim(), 'app');
    await expect(app('eval.report', { report })).rejects.toThrow('"code":"role"');
    await expect(client(socket, 'wrong-token')).rejects.toThrow('"code":');
  });
}, 60_000);

it('never labels a caller-supplied report as already redacted or licensed for sharing', async () => {
  await withHub(async (root) => {
    const cli = await client(join(root, 'hub.sock'), readFileSync(join(root, 'control.token'), 'utf8').trim());
    const report = JSON.stringify({ plan: { id: 'unreviewed-report' }, runs: [] });
    const { handle } = await cli('eval.report', { report });
    const store = await openEvidenceStore({ root: join(root, 'evidence'), readOnly: true });
    expect(await store.get(String(handle).slice(3))).toMatchObject({
      redaction: 'unknown', license: { name: 'session', allows: [] },
    });
  });
}, 60_000);
