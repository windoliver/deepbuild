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

const BIG = 24 * 1024 * 1024;
const KIND = 'ext.inputs.run';

describe('#3057 an output check whose spec carries a job\'s inputs past the 16 MiB a package may send the host', () => {
  it('reaches the sandboxed package whole and is answered, as a speech check on a minute of 48 kHz stereo PCM must be', async () => {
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
    const answer = `(spec: any) => ({ outcome: String(spec?.job?.inputs?.pcm ?? '').length === ${BIG} ? 'passed' : 'failed', testsRun: 1, failures: [], evidence: [], read: [], mask: null })`;
    const p = await h.install({ from: pkgOf('test/inputs', `export default function (deep: any): void {\n  deep.registerCheck('${KIND}', ${answer});\n}\n`, { checks: [KIND] }), builtBy: null });
    expect((await h.check(p)).passed, 'the package passes its conformance').toBe(true);
    const load = await h.load(p);
    expect(load.status === 'loaded' && load.place, `the package loads in the sandbox: ${JSON.stringify(load)}`).toBe('sandbox');
    const spec = { kind: KIND, runner: 'run', inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: {}, job: { params: {}, inputs: { pcm: 'A'.repeat(BIG) } } } as CheckSpec;
    const ran = await h.runCheck(KIND, spec, { checkout: temp(), deadline: 30_000 });
    expect([ran.outcome, ran.failures.map((f) => f.message)]).toEqual(['passed', []]);
  }, 60_000);
});
