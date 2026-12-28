import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC1, REPO } from './helpers.ts';

const SPEC = join(REPO, 'formal/tla-perf/HubWalAndTimerCost.tla');
const CONFIG = join(REPO, 'formal/tla-perf/HubWalAndTimerCost.cfg');
const INVARIANTS = ['BatchedWalCommits', 'ZeroIdlePolling'];

function tlcJar(): string | null {
  const jar = process.env.TLA2TOOLS ?? join(REPO, 'formal/tla-perf/tla2tools.jar');
  return existsSync(jar) ? jar : null;
}

function javaRuns(): boolean {
  return spawnSync('java', ['-version'], { encoding: 'utf8' }).status === 0;
}

describe(`AC1 ${AC1} HubWalAndTimerCost.tla passes with 0 violations`, () => {
  it(`AC1 ${AC1} the spec and its config exist and the config checks BatchedWalCommits and ZeroIdlePolling`, () => {
    expect(existsSync(SPEC), `AC1 ${AC1}: no spec at formal/tla-perf/HubWalAndTimerCost.tla`).toBe(true);
    expect(existsSync(CONFIG), `AC1 ${AC1}: no config at formal/tla-perf/HubWalAndTimerCost.cfg`).toBe(true);
    const spec = readFileSync(SPEC, 'utf8');
    const config = readFileSync(CONFIG, 'utf8');
    for (const name of INVARIANTS) {
      expect(spec, `AC1 ${AC1}: the spec defines no ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*==`, 'm'));
      expect(config, `AC1 ${AC1}: the config checks no ${name}`).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(spec, `AC1 ${AC1}: BatchedWalCommits does not bound commits by 2`).toMatch(/BatchedWalCommits\s*==[^\n]*<=\s*2/);
    expect(spec, `AC1 ${AC1}: ZeroIdlePolling does not hold idle wakeups at 0`).toMatch(/ZeroIdlePolling\s*==[^\n]*=\s*0/);
  });

  it(`AC1 ${AC1} TLC model-checks HubWalAndTimerCost with no error found`, () => {
    if (!existsSync(SPEC) || !existsSync(CONFIG)) throw Error(`AC1 ${AC1}: nothing to check: formal/tla-perf/HubWalAndTimerCost.{tla,cfg} missing`);
    const jar = tlcJar();
    if (!jar || !javaRuns()) throw Error(`BLOCKED: AC1 ${AC1}: TLC can't run here (${!jar ? 'no tla2tools.jar at $TLA2TOOLS or formal/tla-perf/tla2tools.jar' : 'no Java runtime'}); an unrun model check is not a pass`);
    const meta = mkdtempSync(join(tmpdir(), 'tlc4425-'));
    const ran = spawnSync('java', ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-workers', 'auto', '-metadir', meta, '-config', CONFIG, SPEC], { cwd: join(REPO, 'formal/tla-perf'), encoding: 'utf8', timeout: 600_000 });
    const output = `${ran.stdout}\n${ran.stderr}`;
    console.log(`AC1 reading: TLC exit ${ran.status}\n${output.slice(-3000)}`);
    expect(output, `AC1 ${AC1}: TLC found a violation`).not.toMatch(/is violated|Error:/);
    expect(output, `AC1 ${AC1}: TLC did not finish clean`).toMatch(/Model checking completed\. No error has been found\./);
    expect(ran.status, `AC1 ${AC1}: TLC exited ${ran.status}`).toBe(0);
  }, 660_000);
});
