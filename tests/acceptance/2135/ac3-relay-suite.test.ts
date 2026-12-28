import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AC3, build, debugBin, freePort, lastJson, MINUTE, removeTemps, runAsync, selfSignedPem, tempDir } from './helpers.ts';

const NAMED = ['hello', 'joining', 'forwarding', 'keeps_nothing', 'closing'];

interface Check { status?: unknown; failures?: unknown }

describe('#2135 AC3 a relay suite check that never ran is not reported as passed', () => {
  beforeAll(() => build(['-p', 'deep-relay', '--bin', 'deep-relay-suite']), 60 * MINUTE);
  afterAll(removeTemps);

  it(`AC3 ${AC3} with no relay at the address, deep-relay-suite reports no check PASS and the overall status FAIL`, async () => {
    const ca = selfSignedPem(tempDir('ca'));
    const relay = `https://127.0.0.1:${await freePort()}`;
    const r = await runAsync([debugBin('deep-relay-suite'), '--relay', relay, '--ca', ca], 10 * MINUTE);
    expect(r.timedOut, `deep-relay-suite against ${relay}, where nothing listens, finishes within 10 minutes`).toBe(false);
    const report = lastJson(r.stdout) as { status?: unknown; checks?: Record<string, Check> } | null;
    expect(report, `deep-relay-suite's last stdout line is its report (exit ${r.signal ?? r.status}; stderr: ${r.stderr.slice(-1500)})`).toBeTypeOf('object');
    const checks = report!.checks ?? {};
    expect(Object.keys(checks).filter((name) => NAMED.includes(name)).sort(), 'the report names the suite\'s checks').toEqual([...NAMED].sort());
    const passed = Object.entries(checks).filter(([, check]) => check.status === 'PASS').map(([name, check]) => `${name} ${JSON.stringify(check)}`);
    expect(passed, `checks the report reads PASS for a relay at ${relay} that never answered`).toEqual([]);
    expect(report!.status, 'the report\'s overall status').toBe('FAIL');
  }, 15 * MINUTE);
});
