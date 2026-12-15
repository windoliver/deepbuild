import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { CheckSpec } from '@deepbuild/conformance';
import { openAsks } from '@deepbuild/asks';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import { openExtensionHost, openTrust } from '../src/index.js';
import { cleanup, closing, pkgOf, temp } from './package.js';

afterAll(cleanup);

const KIND = 'ext.outputs.run';

describe('#125 a job\'s outputs reach a sandboxed package once for all of its output checks', () => {
  it('gives each check its own job\'s outputs, whole and in order, when runs of two jobs interleave, two outputs hold the same bytes and a check changes what it was given', async () => {
    const dir = temp();
    const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
    const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
    const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
    closing.push(record, supervisor);
    mkdirSync(join(dir, 'home'));
    const trust = await openTrust({ record, now: Date.now });
    const h = await openExtensionHost({ record, supervisor, trust, home: join(dir, 'home'), now: Date.now, release: [] });
    closing.push(h);
    await h.ready();
    const answer = `(spec: any) => { const got = JSON.stringify(spec?.outputs); delete spec.outputs.mesh; const ok = got === JSON.stringify(spec?.job?.params?.want); return { outcome: ok ? 'passed' : 'failed', testsRun: 1, failures: ok ? [] : [{ test: 'outputs', file: '', line: 0, stack: null, assertion: true, message: 'got ' + String(got).slice(0, 12) }], evidence: [], read: [], mask: null }; }`;
    const p = await h.install({ from: pkgOf('test/outputs', `export default function (deep: any): void {\n  deep.registerCheck('${KIND}', ${answer});\n}\n`, { checks: [KIND] }), builtBy: null });
    expect((await h.check(p)).passed, 'the package passes its conformance').toBe(true);
    const load = await h.load(p);
    expect(load.status === 'loaded' && load.place, `the package loads in the sandbox: ${JSON.stringify(load)}`).toBe('sandbox');
    const a = { mesh: 'A'.repeat(4096), delivered: 'A'.repeat(4096), record: 'e30=' };
    const b = { mesh: 'B'.repeat(4096), delivered: 'C'.repeat(4096), record: 'e30=' };
    const run = (outputs: Record<string, string>) => h.runCheck(KIND, { kind: KIND, runner: 'run', inputs: [], depth: 'job', oracle: 'code', contract: null, outputs, job: { params: { want: { ...outputs } }, inputs: {} } } as CheckSpec, { checkout: temp(), deadline: 30_000 });
    const ran = [];
    for (const outputs of [a, a, b, a, b, b]) ran.push(await run(outputs));
    expect(ran.map((r) => [r.outcome, r.failures.map((f) => f.message)])).toEqual(ran.map(() => ['passed', []]));
  }, 60_000);
});
