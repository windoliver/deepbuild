import { describe, expect, it } from 'vitest';
import type { CheckResult, CheckSpec } from '../../../packages/conformance/src/index.ts';
import { openKinds } from '../../../packages/hub/src/kinds.ts';
import type { KindsOptions } from '../../../packages/hub/src/checks-port.ts';
import { verdict, type Run, type Source } from '../../../packages/verdicts/src/index.ts';
import { AC, ASSET_TOOLS_ID, TIMEOUT, hostWithAssetToolsOff, proof, sha256, show, tempDir, type Line } from './helpers.ts';

const IMPORTER = 'free-importer@4.3.0';
const SPEC = { kind: 'asset.import', runner: ASSET_TOOLS_ID, inputs: [], depth: 'unit', oracle: 'code', contract: null, tool: IMPORTER, files: [sha256('a converted chest')] } as unknown as CheckSpec;
const OF = { claim: 'claim:1916', task: 'task:1916', agent: 'an agent', transcript: undefined, route: null };
const HEAD = 'c'.repeat(40);
const T0 = 1_765_065_600_000;

const unusedJob = async (): Promise<never> => { throw Error('an asset.import check starts no agent-runner job'); };
const kindsOptions = (extensions: KindsOptions['extensions']): KindsOptions => ({ submit: unusedJob, wait: unusedJob, cancel: unusedJob, plant: undefined, store: '', extensions } as unknown as KindsOptions);
const shown = (r: CheckResult): string => `${r.outcome}; failures: ${r.failures.map((f) => f.message).join(' | ').slice(0, 2000) || '(none)'}`;

function judge(result: CheckResult, source: Source): Line {
  const check = 'check:asset.import';
  const run: Run = {
    run: 'run:asset.import', check, claim: 'claim:1916', commit: HEAD, digest: `d1:${sha256(check)}`, environment: { os: 'darwin' }, tools: {},
    outcome: result.outcome, started: T0, ended: T0 + 1, tests_run: result.testsRun, reads: [...result.read],
    failures: result.failures.map((f) => ({ test: f.test, message: f.message, cause: 'change:chest', frames: [{ file: f.file, line: f.line }], covers: [], case: null })),
    evidence: [], kept: true,
    ...(result.outcome === 'missing' ? { missing: { cause: result.failures.map((f) => f.message).join('; ') || 'missing', owner: 'you', since: T0 } } : {}),
  };
  return verdict({
    claim: 'claim:1916', agent: 'session:agent', repo: 'repo:chest', task: 'task:1916', commit: HEAD,
    requirements: [{ req: 'R1', depth: 'unit', oracle: 'code', on_base: 'passes' }],
    checks: [{ check, digest: run.digest, source, depth: 'unit', proof: 'test_run', covers: ['R1'], environment: { os: 'darwin' }, tools: {} }],
    runs: [run], changes: [], waivers: [], now: T0 + 2,
  }) as unknown as Line;
}

describe(`${AC[2]} with the asset-tools plug-in off, a check naming asset.import is BLOCKED naming the plug-in, never PASS`, () => {
  it(`${AC[2]} with ${ASSET_TOOLS_ID} installed and not loaded, runCheck names it, a definition's asset.import check reaches the extension host and ends missing with the hub's BLOCKED naming the plug-in, and the verdict is BLOCKED, never PASS`, async () => {
    const { host } = await hostWithAssetToolsOff();
    const ctx = { checkout: tempDir(), deadline: 600_000 };
    const ran = await host.runCheck('asset.import', SPEC, ctx) as CheckResult;
    expect(ran.outcome, `host.runCheck('asset.import') with the plug-in off: ${shown(ran)}`).toBe('missing');
    expect(ran.failures.some((f) => f.message.includes(ASSET_TOOLS_ID)), `host.runCheck names ${ASSET_TOOLS_ID}: ${shown(ran)}`).toBe(true);

    const kinds = await openKinds(kindsOptions(() => host as never));
    expect(kinds.reaches('asset.import', 'definition'), 'a task definition\'s check may name asset.import').toBe(true);
    expect(kinds.definitionSpec(Buffer.from(JSON.stringify(SPEC))), 'a drafted asset.import check reads as its spec').toEqual(SPEC);
    const gate = await kinds.run(SPEC, { ...ctx, now: Date.now } as never, OF);
    expect(gate.outcome, `the definition's asset.import check with the plug-in off: ${shown(gate)}`).toBe('missing');
    expect(gate.failures.map((f) => f.message), 'the hub\'s cause names the kind and the plug-in').toContain(`BLOCKED: the check kind asset.import is the ${ASSET_TOOLS_ID} plug-in's, which isn't loaded`);

    const v = judge(gate, 'definition');
    expect(v.requirements?.[0]?.outcome, `the requirement asset.import covers is BLOCKED: ${show(v.reasons)}`).toBe('BLOCKED');
    expect(v.outcome, 'never PASS').not.toBe('PASS');
    expect(JSON.stringify(v.reasons ?? v), 'the verdict names the plug-in').toContain(ASSET_TOOLS_ID);
    proof('ac2-off.json', { runCheck: ran, gate, verdict: { outcome: v.outcome, requirements: v.requirements, reasons: v.reasons } });
  }, TIMEOUT);
});
