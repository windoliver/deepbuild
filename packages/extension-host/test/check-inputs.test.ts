import { afterAll, describe, expect, it } from 'vitest';
import type { CheckSpec } from '@deepbuild/conformance';
import { cleanup, openCore, openHost, pkgOf, temp } from './package.js';

afterAll(cleanup);

const BIG = 24 * 1024 * 1024;
const KIND = 'ext.inputs.run';

describe('#3057 an output check whose spec carries a job\'s inputs past the 16 MiB a package may send the host', () => {
  it('reaches the sandboxed package whole and is answered, as a speech check on a minute of 48 kHz stereo PCM must be', async () => {
    const h = await openHost(await openCore());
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
