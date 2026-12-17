import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { CLI_PATH, REPO, SKILL_FILES, baseTree, blocked, makeSkill, mergeBase, startHub, type Benchmark, type Hub, type Load } from './helpers.ts';

const ID = '#3235.8aac6e47';
const MARGIN = 0.5;
const LIMIT = 1 + MARGIN;
const RUNS = 5;
const CALLS = 2;

const os = process.getBuiltinModule('node:os');
const CORES = os.cpus().length;
const PLANTED = 2 * CORES + 1;
Object.defineProperty(os, 'loadavg', { value: () => [PLANTED, PLANTED, PLANTED], writable: true, configurable: true });
syncBuiltinESMExports();

const dir = realpathSync(mkdtempSync('/tmp/d3235-'));
const hubs: Hub[] = [];
afterAll(async () => {
  for (const hub of hubs.splice(0)) await hub.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function benchmark(): Promise<Benchmark> {
  return (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
}

function fitNow(b: Benchmark, machine: Record<string, unknown>): { fit: boolean; reason: string } {
  const probe = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: [0, 0, 0, 0, 0].map(() => ({ start: 0, end: 0 })), idle: [1000, 1000, 1000, 1000, 1000] });
  return { fit: probe.status === 'PASS', reason: probe.reason ?? probe.status };
}

const cores = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} the skill audit's budget against the merge base`, () => {
  it(`${ID} the audit of a 200-file skill, agents.propose on this checkout's hub over the merge base's, stays within its 50% margin`, async (ctx: TestContext) => {
    const b = await benchmark();
    const before = fitNow(b, b.fingerprint());
    if (!before.fit) {
      console.log(`${ID} INCONCLUSIVE: not timed, this machine can't judge a budget now: ${before.reason}`);
      ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now: ${before.reason}`);
      return;
    }
    const changeCli = join(REPO, CLI_PATH);
    if (!existsSync(changeCli)) blocked(`${changeCli} is missing: build this checkout with npm run build --workspaces first`);
    const base = mergeBase();
    console.log(`${ID} the merge base: ${base.sha} (${base.how})`);
    const baseCli = baseTree(base.sha, dir);
    const skill = makeSkill(dir);
    const change = await startHub('change', changeCli, REPO, join(dir, 'c'));
    hubs.push(change);
    const was = await startHub('merge base', baseCli, join(dir, 'base-tree'), join(dir, 'b'));
    hubs.push(was);

    const side = async (hub: Hub): Promise<number> => {
      let ms = 0;
      for (let k = 0; k < CALLS; k++) ms += await hub.propose(skill);
      return ms;
    };
    await side(was);
    await side(change);

    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const sides: string[] = [];
    for (let r = 0; r < RUNS; r++) {
      const start = os.loadavg()[0]!;
      const mark = b.idleMark();
      let mine = 0;
      let theirs = 0;
      if (r % 2 === 0) {
        theirs = await side(was);
        mine = await side(change);
      } else {
        mine = await side(change);
        theirs = await side(was);
      }
      idle.push(b.idleSince(mark));
      loads.push({ start, end: os.loadavg()[0]! });
      runs.push(mine / theirs);
      sides.push(`${mine.toFixed(0)}/${theirs.toFixed(0)} ms`);
    }

    const machine = b.fingerprint();
    const verdict = b.judgeLimit({ limit: LIMIT, runs, fingerprint: machine, loads, idle });
    const line = `${ID} the audit of a ${SKILL_FILES}-file skill, ${CALLS} agents.propose calls a side a run, this checkout over the merge base ${base.sha.slice(0, 12)}: `
      + `ratios ${runs.map((x) => x.toFixed(3)).join(', ')} (${sides.join(', ')}) against ${LIMIT}, cores idle over each run ${cores(idle)}, `
      + `planted one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} on ${CORES} cores, ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: `
      + `${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(line);
    expect(verdict.status, `FAIL ${line}`).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;
    const counted = idle.every((c) => c !== null && c >= 1000);
    const after = fitNow(b, machine);
    if (after.fit && counted) {
      expect(verdict.status, `a fit reference Mac with every run leaving a core or more idle must be judged, not read as ${verdict.status}: ${line}`).toBe('PASS');
    }
    ctx.skip(`INCONCLUSIVE ${line}`);
  },
  // deadline: the merge base's tree exported, its node_modules cloned and its workspaces built, two hubs started, and 12 rounds of 200-file proposals
  1_140_000);
});
