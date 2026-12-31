// The gate runner's stale runs (#45): a slow run is outdated only by a newer claim whose snapshot changed its check's
// inputs; a newer claim with the same tree, a question answered and the same words stopped again, carries the run and
// writes no run.stale.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { packageScriptOf } from '@deepbuild/checks-command';
import type { Added, RecordedRun } from '@deepbuild/gate';
import { openLeases, SLOW_SLOT } from '@deepbuild/leases';
import { openRecord, type Connection, type EventInput } from '@deepbuild/record';
import { GateRunner, type ClaimCheck, type GateOptions, type RunKey } from '../src/gate-runner.js';
import { HeavyQueue } from '../src/heavy.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'gate-runner-'));
  dirs.push(dir);
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  git('add', '-A');
  git('commit', '-qm', 'one');
  return dir;
}
/** The service's snapshot of a worktree as it stands: its tree written from every change added, as the base-commit service does. */
function checkoutsOf(dir: string): ReturnType<GateOptions['checkouts']> {
  let snapshots = 0;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_INDEX_FILE: join(dir, '.git', 'snapshot-index') } }).toString().trim();
  return {
    budget: () => ({ since: Date.now() }),
    snapshot: async () => { git('add', '-A'); return { commit: `snap${++snapshots}`, wrote: true, tree: git('write-tree') }; },
    checkout: async () => ({ dir, commit: 'snap' }),
    ended: async () => undefined,
  } as unknown as ReturnType<GateOptions['checkouts']>;
}
function gateOn(checks: Parameters<GateRunner['stop']>[0]['checks'], extra: Partial<GateOptions> = {}) {
  const dir = repo();
  const appended: EventInput[] = [];
  const ends = new Map<string, (outcome: string) => void>();
  let runs = 0;
  const gate = new GateRunner({
    raw: async () => [{ ms: 60_000 }], now: () => Date.now(), append: async (_c, input) => { appended.push(input); }, core: {} as Connection,
    start: async () => `run${++runs}`, ended: (run) => new Promise((done) => ends.set(run, done)), slots: () => ({ free: 1 }), budget_ms: 10, hold_ms: 100,
    checkouts: () => checkoutsOf(dir), invalid: async () => undefined, stopping: () => false, stoodIn: async () => undefined, ...extra,
  });
  const stop = (claim: string) => gate.stop({ session: 'S', claim, task: 'task:1', cwd: dir, base: 'b', requirements: [], checks, stopAt: Date.now() });
  const recorded = (run: string, outcome: string, stdout = '', read: string[] = [], failures: unknown[] = []) => gate.recorded(run, {
    run, outcome, testsRun: 1, failures, evidence: [], read, mask: null, exit: outcome === 'passed' ? 0 : 1,
    output: { stdout, stderr: '', sha256: { stdout: '', stderr: '' } }, attempts: [], seeded: [], contract: null,
  } as unknown as RecordedRun);
  const ended = (run: string, outcome: string, stdout: string) => { recorded(run, outcome, stdout); ends.get(run)!(outcome); };
  return { dir, appended, ends, gate, stop, recorded, ended };
}
const check = { check: 'slow-check', approved: 'x', command: 'sh slow-check', covers: ['R1'], depth: 'unit' as const, on_base: 'passes' as const, asserts: [] };
const until = async (test: () => boolean) => { for (let i = 0; i < 50 && !test(); i++) await new Promise((r) => setTimeout(r, 20)); };
const reached = async (test: () => boolean, what: string) => { await until(test); expect(test(), `timed out waiting until ${what}`).toBe(true); };
const EMPTY_SHA = createHash('sha256').update('').digest('hex');
const passedWithDigests = (gate: GateRunner, ends: Map<string, (outcome: string) => void>, run: string) => {
  gate.recorded(run, { run, outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null, exit: { code: 0, signal: null, cause: 'exit' }, output: { stdout: '', stderr: '', sha256: { stdout: EMPTY_SHA, stderr: EMPTY_SHA } }, attempts: [], seeded: [], contract: null } as unknown as RecordedRun);
  ends.get(run)!('passed');
};
const judgedVerdicts = () => {
  const seen = new Map<string, ReturnType<GateRunner['verdictOf']>>();
  let of: GateRunner | undefined;
  return { seen, judged: async (claim: string) => { seen.set(claim, of?.verdictOf(claim)); }, reads: (gate: GateRunner) => { of = gate; } };
};

describe('a slow run outdated by a newer claim', () => {
  it('is recorded stale only when the newer claim changed its check\'s inputs, naming that claim; the same tree stopped again outdates nothing', async () => {
    const { dir, appended, ends, gate, stop } = gateOn([check]);
    const first = await stop('claim:A');
    expect(first.slow).toEqual(['slow-check']);
    gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    expect(ends.has('run1'), 'the slow run started at the turn end').toBe(true);
    // The same tree again: a question answered, the agent stops with the same words.
    const again = await stop('claim:B');
    expect(again.changed, 'nothing changed').toBe(false);
    // Then a real change.
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    const changed = await stop('claim:C');
    expect(changed.changed).toBe(true);
    ends.get('run1')!('passed');
    await until(() => appended.some((e) => e.kind === 'run.stale'));
    const stale = appended.filter((e) => e.kind === 'run.stale');
    expect(stale.map((e) => (e.data as { newer_claim: string }).newer_claim), 'outdated by the claim that changed the tree, never the one that didn\'t').toEqual(['claim:C']);
  }, 30_000);

  it('a run no newer claim changed the inputs of ends with no run.stale', async () => {
    const { appended, ends, gate, stop } = gateOn([check]);
    await stop('claim:A');
    gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    await stop('claim:B');
    ends.get('run1')!('passed');
    await new Promise((r) => setTimeout(r, 300));
    expect(appended.filter((e) => e.kind === 'run.stale'), 'the run is still the newest tree\'s').toEqual([]);
  }, 30_000);
});

describe("one snapshot of a check running at a time for one session's ask (#29)", () => {
  it("sends a newer claim's check to the slow lane while an older snapshot's fast run of it is going", async () => {
    const quick = { ...check, check: 'quick', expected_ms: 1 };
    const { dir, stop } = gateOn([quick], { budget_ms: 60_000 });
    expect((await stop('claim:A')).fast).toEqual(['quick']);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    const newer = await stop('claim:B');
    expect([newer.fast, newer.slow], "the older snapshot's run is still going, so the newer one takes a queued place").toEqual([[], ['quick']]);
  }, 30_000);

  it("runs another ask's claim's check in its fast lane while one ask's run of it is going", async () => {
    const quick = { ...check, check: 'quick', expected_ms: 1 };
    const { dir, gate, stop } = gateOn([quick], { budget_ms: 60_000 });
    expect((await stop('claim:A')).fast).toEqual(['quick']);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    const other = await gate.stop({ session: 'S', claim: 'claim:B', task: 'task:2', cwd: dir, base: 'b', requirements: [], checks: [quick], stopAt: Date.now() });
    expect([other.fast, other.slow], "the run going is another ask's, so this ask's check still runs while the agent waits").toEqual([['quick'], []]);
  }, 30_000);

  it("starts a newer claim's queued run once the older snapshot's fast run of the check has ended", async () => {
    const quick = { ...check, check: 'quick', expected_ms: 1 };
    const { dir, ends, gate, stop } = gateOn([quick], { budget_ms: 60_000 });
    await stop('claim:A');
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    expect((await stop('claim:B')).slow).toEqual(['quick']);
    await gate.turnEnded('claim:B');
    expect(ends.has('run2'), "the newer snapshot's place waits while the older one's fast run goes").toBe(false);
    ends.get('run1')!('passed');
    await until(() => ends.has('run2'));
    expect(ends.has('run2'), 'and its run starts once that fast run has ended').toBe(true);
  }, 30_000);

  it("starts a newer claim's queued slow run only once the older snapshot's run of the check has ended", async () => {
    const { dir, ends, gate, stop } = gateOn([check]);
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stop('claim:B');
    await gate.turnEnded('claim:B');
    await until(() => ends.has('run2'));
    expect(ends.has('run2'), "the newer snapshot's run waits while the older one's runs").toBe(false);
    ends.get('run1')!('passed');
    await until(() => ends.has('run2'));
    expect(ends.has('run2'), 'and starts once it has ended').toBe(true);
  }, 30_000);

  it("starts an older snapshot's admitted run when the record holds a newer claim of its ask whose stop never reached the gate", async () => {
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const raw = async (sql: string) => (sql.includes("'claim.made'") ? [{ newest_claim: 'B' }] : [{ ms: 60_000 }]);
    const { ends, gate, stop } = gateOn([check], {
      raw,
      start: async (r) => {
        await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return 'run1';
      },
    });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    release();
    await reached(() => ends.has('run1') || gate.verdictOf('claim:A')?.checks[0]?.never_started === true, "claim A's run started or its check read never started");
    expect(ends.has('run1'), "a claim whose snapshot is unknown to the gate outdates nothing, so the run is not left unrun for it").toBe(true);
  }, 30_000);

  it("leaves a check withdrawn for a newer claim answered proceed pending on both claims, and runs it at the next turn end", async () => {
    const started: string[] = [];
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const { seen, judged, reads } = judgedVerdicts();
    const { dir, gate, stop } = gateOn([check], {
      judged,
      start: async (r) => {
        started.push(r.claim);
        if (r.claim === 'claim:A') await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return `run${started.length}`;
      },
    });
    reads(gate);
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => started.length > 0);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stop('claim:B');
    release();
    await reached(() => seen.get('claim:A')?.checks[0]?.never_started === true, "claim A's check read never started once claim B was answered proceed");
    const read = (v: ReturnType<GateRunner['verdictOf']>) => [v?.outcome === 'PASS', v?.stale, v?.checks.map((c) => c.outcome)];
    expect([read(seen.get('claim:A')), read(gate.verdictOf('claim:B')), started], "the withdrawn check passes on neither claim, the older reads stale, and nothing starts while the agent keeps working").toEqual([[false, true, ['pending']], [false, false, ['pending']], ['claim:A']]);
    writeFileSync(join(dir, 'a.txt'), 'three\n');
    await stop('claim:C');
    await gate.turnEnded('claim:C');
    await until(() => started.includes('claim:C'));
    expect(started, "the next stop whose reply ends the turn runs the check on its snapshot").toEqual(['claim:A', 'claim:C']);
  }, 30_000);

  it("runs the newest claim's check when each of several claims of the ask outdates the one before", async () => {
    const started: string[] = [];
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const { seen, judged, reads } = judgedVerdicts();
    const { dir, ends, gate, stop } = gateOn([check], {
      judged,
      start: async (r) => {
        started.push(r.claim);
        if (r.claim === 'claim:A') await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return `run${started.length}`;
      },
    });
    reads(gate);
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => started.length > 0);
    for (const [claim, text] of [['claim:B', 'two'], ['claim:C', 'three']] as const) {
      writeFileSync(join(dir, 'a.txt'), `${text}\n`);
      await stop(claim);
      await gate.turnEnded(claim);
    }
    release();
    await until(() => started.includes('claim:C'));
    await reached(() => ends.has('run2') && seen.get('claim:A')?.checks[0]?.never_started === true, "claim C's run started and claim A's check read never started");
    expect([started, seen.get('claim:A')?.checks.map((c) => [c.outcome, c.never_started, c.reasons.some((r) => r.endsWith(': never started on this snapshot (newer_claim)'))])], "the newest claim's run starts once the older ones are outdated").toEqual([['claim:A', 'claim:C'], [['pending', true, true]]]);
  }, 30_000);

  it("withdraws an older snapshot's slow run that has yet to start once a newer claim of the ask is made", async () => {
    const asked: Parameters<GateOptions['start']>[0][] = [];
    const admitted = new Promise<string>(() => undefined);
    const { dir, gate, stop } = gateOn([check], {
      start: async (r) => {
        asked.push(r);
        return admitted;
      },
    });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => asked.length > 0);
    expect(await asked[0]!.wanted?.(), 'its start is wanted while no newer claim is made').toBe(true);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stop('claim:B');
    expect(await asked[0]!.wanted?.(), "a newer claim of the ask is made before the older snapshot's run started").toBe(false);
  }, 30_000);

  it("leaves a withdrawn start's check never started for the newer claim, not missing", async () => {
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const { seen, judged, reads } = judgedVerdicts();
    const { dir, gate, stop } = gateOn([check], {
      judged,
      start: async (r) => {
        await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return 'run1';
      },
    });
    reads(gate);
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stop('claim:B');
    release();
    await reached(() => seen.get('claim:A')?.checks[0]?.never_started === true, "claim A's withdrawn start read never started for claim B");
    expect(seen.get('claim:A')?.checks.map((c) => [c.outcome, c.never_started, c.reasons.some((r) => r.endsWith(': never started on this snapshot (newer_claim)'))]), "the withdrawn start's check reads never started for the newer claim, not missing").toEqual([['pending', true, true]]);
  }, 30_000);

  it("starts an older snapshot's admitted run when the newer claim kept the tree, and the newer claim then runs its own", async () => {
    const started: string[] = [];
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const { ends, gate, stop } = gateOn([check], {
      start: async (r) => {
        started.push(r.claim);
        await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return `run${started.length}`;
      },
    });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => started.length > 0);
    expect((await stop('claim:B')).changed, 'the same tree stopped again').toBe(false);
    release();
    await until(() => ends.has('run1'));
    expect(ends.has('run1'), "a newer claim that changed none of the check's inputs leaves the older run to start").toBe(true);
    await gate.turnEnded('claim:B');
    passedWithDigests(gate, ends, 'run1');
    await until(() => ends.has('run2'));
    passedWithDigests(gate, ends, 'run2');
    await until(() => gate.verdictOf('claim:B')?.checks.every((c) => c.outcome !== 'pending') ?? false);
    expect([started, gate.verdictOf('claim:B')?.checks.map((c) => c.outcome)], "the newer claim's check gets its own verdict once the older run has ended").toEqual([['claim:A', 'claim:B'], ['PASS']]);
  }, 30_000);

  it("starts an older snapshot's admitted run when the claim that changed the tree is another ask's", async () => {
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const { dir, ends, gate, stop } = gateOn([check], {
      start: async (r) => {
        await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return 'run1';
      },
    });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    const other = await gate.stop({ session: 'S', claim: 'claim:B', task: 'task:2', cwd: dir, base: 'b', requirements: [], checks: [check], stopAt: Date.now() });
    expect(other.changed, 'the other ask changed the tree').toBe(true);
    release();
    await until(() => ends.has('run1'));
    expect(ends.has('run1'), "a claim of another ask outdates none of this ask's runs").toBe(true);
  }, 30_000);

  it("names this ask's own newer claim in run.stale when another ask's claim changed the tree first", async () => {
    const { appended, dir, ended, ends, gate, stop } = gateOn([check]);
    const stopFor = (claim: string, task: string) => gate.stop({ session: 'S', claim, task, cwd: dir, base: 'b', requirements: [], checks: [check], stopAt: Date.now() });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stopFor('claim:B', 'task:2');
    await stopFor('claim:C', 'task:1');
    ended('run1', 'passed', '');
    await until(() => appended.some((e) => e.kind === 'run.stale'));
    const stale = appended.filter((e) => e.kind === 'run.stale').map((e) => (e.data as { newer_claim: string }).newer_claim);
    expect(stale, "this ask's claim on the new tree outdates its run, though the other ask's claim took that tree first").toEqual(['claim:C']);
  }, 30_000);

  it("withdraws an older snapshot's admitted run when this ask's claim lands on a tree another ask's claim took first", async () => {
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const started: string[] = [];
    const { seen, judged, reads } = judgedVerdicts();
    const { dir, gate, stop } = gateOn([check], {
      judged,
      start: async (r) => {
        started.push(r.claim);
        await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return `run${started.length}`;
      },
    });
    reads(gate);
    const stopFor = (claim: string, task: string) => gate.stop({ session: 'S', claim, task, cwd: dir, base: 'b', requirements: [], checks: [check], stopAt: Date.now() });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => started.length > 0);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stopFor('claim:B', 'task:2');
    await stopFor('claim:C', 'task:1');
    release();
    await reached(() => seen.get('claim:A')?.checks[0]?.never_started === true, "claim A's run withdrawn for claim C on the tree the other ask took read never started");
    expect(seen.get('claim:A')?.checks.map((c) => [c.outcome, c.never_started, c.reasons.some((r) => r.endsWith(': never started on this snapshot (newer_claim)'))]), "the older run withdrawn for this ask's claim on the tree another ask took first reads never started for that claim").toEqual([['pending', true, true]]);
  }, 30_000);

  it("starts an older snapshot's admitted run when this ask's claim goes back to its tree after another ask's claim changed it", async () => {
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    const started: string[] = [];
    const { dir, ends, gate, stop } = gateOn([check], {
      start: async (r) => {
        started.push(r.claim);
        await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return `run${started.length}`;
      },
    });
    const stopFor = (claim: string, task: string) => gate.stop({ session: 'S', claim, task, cwd: dir, base: 'b', requirements: [], checks: [check], stopAt: Date.now() });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => started.length > 0);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stopFor('claim:B', 'task:2');
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    await stopFor('claim:C', 'task:1');
    release();
    await until(() => ends.has('run1'));
    expect(ends.has('run1'), "this ask's claim is on its run's own tree again").toBe(true);
  }, 30_000);

  it("starts no merge-base run for a withdrawn start's check", async () => {
    const started: string[] = [];
    let release!: () => void;
    const admitted = new Promise<void>((done) => { release = done; });
    let worktree = '';
    const { dir, gate, stop } = gateOn([check], {
      checkouts: () => ({ ...checkoutsOf(worktree), baseCheckout: async () => ({ dir: worktree, commit: 'base', standIns: [] }) }) as unknown as ReturnType<GateOptions['checkouts']>,
      start: async (r) => {
        started.push(r.claim);
        await admitted;
        if (await r.wanted?.() === false) throw Error('withdrawn');
        return `run${started.length}`;
      },
    });
    worktree = dir;
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => started.length > 0);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stop('claim:B');
    release();
    await until(() => started.length > 1 || !gate.atWork('claim:A'));
    expect(started, "the older claim's one start, withdrawn, and nothing after it").toEqual(['claim:A']);
  }, 30_000);

  it("keeps an ask's queued place when another ask's claim of a check of the same name comes before a slot frees", async () => {
    const started: string[] = [];
    let free = 0;
    const { dir, gate } = gateOn([check], { start: async (r) => { started.push(r.claim); return `run${started.length}`; }, slots: () => ({ free }) });
    const stopFor = (claim: string, task: string) => gate.stop({ session: 'S', claim, task, cwd: dir, base: 'b', requirements: [], checks: [check], stopAt: Date.now() });
    await stopFor('claim:A', 'task:1');
    await gate.turnEnded('claim:A');
    expect(started, 'no slot is free, so the place waits in the queue').toEqual([]);
    await stopFor('claim:B', 'task:2');
    free = 2;
    await gate.turnEnded('claim:B');
    await until(() => started.includes('claim:A'));
    expect(started.includes('claim:A'), "another ask's claim took nothing of this ask's queued place, which starts once slots free").toBe(true);
  }, 30_000);

  it("starts each ask's slow run when one stop claims two asks with a check of the same name", async () => {
    const started: string[] = [];
    const { dir, gate } = gateOn([check], { start: async (r) => { started.push(r.claim); return `run${started.length}`; }, slots: () => ({ free: 2 }) });
    const stopFor = (claim: string, task: string) => gate.stop({ session: 'S', claim, task, cwd: dir, base: 'b', requirements: [], checks: [check], stopAt: Date.now() });
    await stopFor('claim:A', 'task:1');
    await stopFor('claim:B', 'task:2');
    await gate.turnEnded('claim:A');
    await gate.turnEnded('claim:B');
    await until(() => started.includes('claim:A'));
    expect(started.includes('claim:A'), "another ask's claim at the same stop outdates nothing of this ask's, nor takes its queued place").toBe(true);
  }, 30_000);
});

it('a check that fails with two silencing directives taken out names what each hid, though the run names the second file past what is shown', async () => {
  const directive = (file: string): Added => ({ file, line: 1, end: 1, directive: '// eslint-disable', tools: ['eslint'], from: 0, to: 0, base: null });
  const { dir, ends, gate, stop, recorded } = gateOn([{ ...check, check: 'lint', approved: null, covers: [], source: 'spec' as const }], { raw: async (sql) => (sql.includes('learned_layer') ? [] : [{ ms: 60_000 }]), silencers: { added: async () => () => [directive('src/a.js'), directive('src/b.js')], bare: async () => undefined } });
  await stop('claim:A');
  gate.turnEnded('claim:A');
  const printed = `${dir}/src/a.js: ${'1:1 error no-undef '.repeat(300)}\n${dir}/src/b.js: 1:1 error no-undef`;
  for (const [run, outcome, failures] of [['run1', 'passed', []], ['run2', 'failed', [{ test: '(run)', file: '.', line: 1, stack: printed, assertion: false, message: 'the command exited 1' }]]] as const) {
    await until(() => ends.has(run));
    recorded(run, outcome, printed, [], [...failures]);
    ends.get(run)!(outcome);
  }
  await until(() => gate.verdictOf('claim:A')?.outcome !== 'pending');
  const shown = printed.replaceAll(`${dir}/`, '').slice(0, 4000);
  expect(gate.verdictOf('claim:A')?.directives).toEqual(['src/a.js', 'src/b.js'].map((file) => ({ file, line: 1, directive: '// eslint-disable', hid: [shown] })));
}, 30_000);

it('a check of what no file holds runs again on the same tree, and one of the tree carries its result', async () => {
  const { ends, gate, stop } = gateOn([check, { ...check, check: 'host-check', fresh: true }]);
  expect((await stop('claim:A')).slow.sort()).toEqual(['host-check', 'slow-check']);
  gate.turnEnded('claim:A');
  for (const run of ['run1', 'run2']) {
    await until(() => ends.has(run));
    ends.get(run)!('passed');
  }
  await until(() => gate.verdictOf('claim:A')?.checks.every((c) => c.outcome !== 'pending') ?? false);
  const again = await stop('claim:B');
  expect([...again.fast, ...again.slow]).toEqual(['host-check']);
}, 30_000);

// What #2218's blind suite doesn't reach of a spec check's runs on one claim: it shows the clean runs (29) and a pass
// then a fail; these are the other two ends, three failures and a run that didn't count.
describe("a spec check's runs on one claim (#2218)", () => {
  const spec = { ...check, check: 'spec-check', approved: null, covers: [], source: 'spec' as const, runs: 3 };
  /** A claim on the spec check whose runs each end as `outcome` as they start, `runs` of them at most, each with its record kept unless `kept` is false: the runs that started, and the check as it stands. */
  async function claim(outcome: 'failed' | 'uncounted', runs: number, kept = true) {
    const { ends, gate, stop, recorded } = gateOn([spec]);
    await stop('claim:A');
    gate.turnEnded('claim:A');
    for (let i = 1; i <= runs; i++) {
      await until(() => ends.has(`run${i}`));
      if (!ends.has(`run${i}`)) break;
      if (kept) recorded(`run${i}`, outcome);
      ends.get(`run${i}`)!(outcome);
    }
    await new Promise((r) => setTimeout(r, 300));
    return { started: [...ends.keys()], check: gate.verdictOf('claim:A')?.checks.find((c) => c.check === 'spec-check') };
  }

  it('after a run fails, two more start and no fourth: three failures are its FAIL', async () => {
    const { started, check } = await claim('failed', 4);
    expect(started, 'a check that needs 3 clean runs gets up to two more runs after its first fails').toEqual(['run1', 'run2', 'run3']);
    expect(check?.outcome).toBe('FAIL');
    expect(check?.counted).toEqual(['run1', 'run2', 'run3']);
  }, 30_000);

  it('runs that fail with no record kept, as when the runner itself throws, still end at three', async () => {
    const { started } = await claim('failed', 5, false);
    expect(started, 'each failure counts toward the three whether or not its record was kept').toEqual(['run1', 'run2', 'run3']);
  }, 30_000);

  it('two clean runs that read different files, and so land on different keys, both count for the claim', async () => {
    const keys: RunKey[] = [];
    const { dir, ends, gate, stop, recorded } = gateOn([{ ...spec, runs: 2 }], { start: async (r) => { keys.push(r.key!); return `run${keys.length}`; } });
    writeFileSync(join(dir, 'b.txt'), 'two\n');
    await stop('claim:A');
    gate.turnEnded('claim:A');
    for (const [i, read] of [['a.txt'], ['b.txt']].entries()) {
      const run = `run${i + 1}`;
      await until(() => ends.has(run));
      expect(ends.has(run), `${run} of the 2 the check needs started`).toBe(true);
      await gate.keyed(keys[i]!, run, recorded(run, 'passed', '', read));
      ends.get(run)!('passed');
    }
    await new Promise((r) => setTimeout(r, 300));
    expect(gate.verdictOf('claim:A')?.checks.find((c) => c.check === 'spec-check')?.counted.sort()).toEqual(['run1', 'run2']);
  }, 30_000);

  it("a run that didn't count ends its runs: no other starts, and the check never passes on it", async () => {
    const { started, check } = await claim('uncounted', 2);
    expect(started, 'an uncounted run says nothing of the check, so the next would say nothing either').toEqual(['run1']);
    expect(check?.outcome).toBe('INCONCLUSIVE');
  }, 30_000);
});

const LOADED = { load: () => ({ load: 1, cores: 4 }) };
const PINNED = { ...check, check: 'pinned-timing', commit: 'c1', timing: true };

describe('a check pinned to a commit of its own (#325)', () => {
  it('a timing run that failed under load and passed rerun alone (#352): a later claim on that commit gets the rerun, not the run under load', async () => {
    let idle = 400;
    const { dir, appended, ends, gate, stop, ended } = gateOn([PINNED], { ...LOADED, idle: () => () => idle });
    await stop('claim:A');
    gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    ended('run1', 'failed', 'under load');
    await until(() => appended.some((e) => e.kind === 'run.under_load'));
    idle = 2000;
    for (let i = 0; i < 100 && !ends.has('run2'); i++) await new Promise((r) => setTimeout(r, 50));
    expect(ends.has('run2'), 'the run under load was rerun alone').toBe(true);
    ended('run2', 'passed', 'alone');
    await new Promise((r) => setTimeout(r, 200));
    // A later claim on another tree: the pinned check isn't run again there.
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await stop('claim:B');
    expect(gate.outputOf('claim:B', 'pinned-timing')).toBe('alone');
  }, 30_000);

  it("a drift rerun of a timing check that fails under load again is set aside and rerun alone again; the old run under load doesn't decide it", async () => {
    let idle = 400;
    const { appended, ends, gate, stop, ended } = gateOn([PINNED], { ...LOADED, idle: () => () => idle });
    const underLoad = () => appended.filter((e) => e.kind === 'run.under_load').map((e) => (e.data as { run: string }).run);
    await stop('claim:A');
    gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    ended('run1', 'failed', 'under load');
    await until(() => underLoad().length === 1);
    idle = 2000;
    await until(() => ends.has('run2'));
    ended('run2', 'passed', 'alone');
    await new Promise((r) => setTimeout(r, 200));
    // The claim's state drifts and the check reruns, under load again.
    idle = 400;
    expect(gate.rerun('claim:A', ['pinned-timing'], { digests: [], files: {}, pinned: {} })).toBe(true);
    await until(() => ends.has('run3'));
    ended('run3', 'failed', 'under load again');
    for (let i = 0; i < 40 && underLoad().length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    expect(underLoad(), 'the new run under load is set aside like the first').toEqual(['run1', 'run3']);
    expect(gate.verdictOf('claim:A')?.reasons.join('\n'), 'the reason names the new run, not the old one').toMatch(/run3 failed with 0.4 cores idle/);
    expect(gate.verdictOf('claim:A')?.reasons.join('\n')).not.toMatch(/run1 failed/);
    idle = 2000;
    for (let i = 0; i < 100 && !ends.has('run4'); i++) await new Promise((r) => setTimeout(r, 50));
    expect(ends.has('run4'), 'the rerun was rerun alone').toBe(true);
    ended('run4', 'passed', 'alone again');
    await new Promise((r) => setTimeout(r, 200));
    expect(gate.outputOf('claim:A', 'pinned-timing')).toBe('alone again');
    // The rerun alone decides: the two runs under load count for nothing (the fixture's digest-less evidence keeps it INCONCLUSIVE here).
    expect(gate.verdictOf('claim:A')?.checks.find((c) => c.check === 'pinned-timing')?.counted).toEqual(['run4']);
  }, 30_000);
});

describe("the hub's timing rerun sets a run aside by the gate package's rule, setAsideUnderLoad (#1982)", () => {
  it('a planted rule that counts a run under load (counts-run-under-load) makes the hub count the failed run under load: nothing set aside, no run alone', async () => {
    const { appended, ends, gate, stop, ended } = gateOn([{ ...check, check: 'timing-check', timing: true }], { ...LOADED, idle: () => () => 400, plant: 'counts-run-under-load' });
    await stop('claim:A');
    gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    ended('run1', 'failed', 'under load');
    const timed = () => gate.verdictOf('claim:A')?.checks.find((c) => c.check === 'timing-check');
    await until(() => timed()?.outcome !== 'pending' || appended.some((e) => e.kind === 'run.under_load'));
    expect(appended.filter((e) => e.kind === 'run.under_load'), 'the planted rule sets no run aside under load').toEqual([]);
    expect(timed()?.counted, 'the failed run under load counts').toEqual(['run1']);
    expect(timed()?.outcome, 'and decides the check with no run alone').toBe('FAIL');
    expect(ends.has('run2')).toBe(false);
  }, 30_000);
});

describe("an agent's heavy command on its last claim's unchanged tree (#29)", () => {
  function headCheckoutsOf(dir: string): ReturnType<GateOptions['checkouts']> {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_INDEX_FILE: join(dir, '.git', 'snapshot-index') } }).toString().trim();
    return {
      budget: () => ({ since: Date.now() }),
      snapshot: async () => {
        git('add', '-A');
        const tree = git('write-tree');
        return { commit: `${git('rev-parse', 'HEAD')}:${tree}`, wrote: true, tree };
      },
      checkout: async () => ({ dir, commit: 'snap' }),
      ended: async () => undefined,
    } as unknown as ReturnType<GateOptions['checkouts']>;
  }
  async function failedOnce(own: Partial<ClaimCheck>, files: Record<string, string> = {}, claimedIn = '', extra: Partial<GateOptions> = {}, early?: { joins: boolean; then: (dir: string) => void }, ran: Partial<RecordedRun> = {}) {
    let at = '';
    const checkedOut: string[][] = [];
    const checks = [{ ...check, command: 'npm test', ...own }];
    const { ends, gate, dir } = gateOn(checks, {
      raw: async (sql) => (sql.includes('FROM verdicts') ? [{ handle: 'verdict:V', outcome: 'FAIL' }] : [{ ms: 60_000 }]),
      checkouts: () => ({ ...headCheckoutsOf(at), checkout: async (o: { runs: string[] }) => { checkedOut.push(o.runs); return { dir: at, commit: 'snap' }; } }) as unknown as ReturnType<GateOptions['checkouts']>,
      packageScript: async (command, cwd) => packageScriptOf(command, cwd),
      ...extra,
    });
    at = dir;
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    const stop = (r: Partial<Parameters<GateRunner['stop']>[0]>) => gate.stop({ session: 'S', claim: 'claim:A', task: 'task:1', cwd: join(dir, claimedIn), base: 'b', requirements: [], checks, stopAt: Date.now(), ...r });
    if (early) {
      await stop({ checks: [], definition: 'pending', joins: early.joins });
      early.then(dir);
    }
    await stop(early ? { definition: 'locked', joins: true } : {});
    gate.turnEnded('claim:A');
    if (!own.prerequisite) {
      await until(() => ends.has('run1'));
      gate.recorded('run1', {
        run: 'run1', outcome: 'failed', testsRun: 1, failures: [], evidence: [], read: [], mask: null, exit: { code: 3, signal: null, cause: 'exit' },
        output: { stdout: '', stderr: '', sha256: { stdout: '', stderr: '' } }, attempts: [], seeded: [], contract: null, ...ran,
      } as unknown as RecordedRun);
      ends.get('run1')!(ran.outcome ?? 'failed');
    }
    await until(() => gate.verdictOf('claim:A')?.outcome !== 'pending');
    const held = mkdtempSync(join(tmpdir(), 'heavy-reuse-'));
    dirs.push(held);
    const now = () => Date.now();
    const table = await openLeases({ record: await openRecord({ path: join(held, 'record.db'), now }), now, cores: 4 });
    const q = new HeavyQueue({ table, now, slow: SLOW_SLOT, worktreeOf: () => undefined, agentOf: () => undefined, append: async () => 'e', reused: (session, command, cwd) => gate.reusedBy(session, command, cwd) });
    const asked = (command: string, cwd = dir) => q.wait({ command, cwd, jobs: 'none' }, { pid: process.pid, start: '' }, async () => 'S');
    return { dir, asked, q, table, gate, checks, checkedOut };
  }
  const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });

  it("is answered with the carried verdict and its last run's own exit code, 3, and never takes a place in the queue or a lease", async () => {
    const { asked, q, table } = await failedOnce({});
    const reply = await asked('npm test');
    expect(reply.status, JSON.stringify(reply)).toBe('reused');
    expect(reply.exit, "the last run's own exit code, not one made from the verdict's outcome").toBe(3);
    expect(String(reply.line)).toContain('verdict:V');
    expect(q.waits('S')).toBe(false);
    expect(await table.leases()).toEqual([]);
  }, 30_000);

  it('is answered from the claim that ran the check when a later claim on the same tree carried its result with no checkout', async () => {
    const { dir, asked, gate, checks, checkedOut } = await failedOnce({});
    await gate.stop({ session: 'S', claim: 'claim:B', task: 'task:1', cwd: dir, base: 'b', requirements: [], checks, stopAt: Date.now() });
    expect(checkedOut.some((runs) => runs.includes('claim:B')), "claim B carried claim A's result and took no checkout").toBe(false);
    const reply = await asked('npm test');
    expect(reply.status, `the carried verdict still answers the agent's npm test: ${JSON.stringify(reply)}`).toBe('reused');
  }, 30_000);

  it('runs again once an install the tree ignores changed before a later claim carried the result with no checkout', async () => {
    const { dir, asked, gate, checks, checkedOut } = await failedOnce({}, { '.gitignore': 'node_modules/\n' });
    mkdirSync(join(dir, 'node_modules', 'dep'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', 'dep', 'package.json'), '{"version":"2.0.0"}');
    await gate.stop({ session: 'S', claim: 'claim:B', task: 'task:1', cwd: dir, base: 'b', requirements: [], checks, stopAt: Date.now() });
    expect(checkedOut.some((runs) => runs.includes('claim:B')), "claim B carried claim A's result and took no checkout").toBe(false);
    expect((await asked('npm test')).status, 'a run that never saw the new install answers no later command').not.toBe('reused');
  }, 30_000);

  it('runs again once a file of the tree changed', async () => {
    const { dir, asked } = await failedOnce({});
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs again on the same tree under a new HEAD', async () => {
    const { dir, asked } = await failedOnce({});
    git(dir, 'commit', '-q', '--allow-empty', '-m', 'two');
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs again once an install the tree ignores changed', async () => {
    const { dir, asked } = await failedOnce({}, { '.gitignore': 'node_modules/\n' });
    mkdirSync(join(dir, 'node_modules', 'dep'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', 'dep', 'package.json'), '{"version":"2.0.0"}');
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it("runs again when the package script's command gets arguments the check's never had", async () => {
    const { asked } = await failedOnce({ command: 'node suite.mjs' }, { 'package.json': '{"scripts":{"test":"node suite.mjs"}}' });
    expect((await asked('npm test')).status, 'the bare package script is the check').toBe('reused');
    expect((await asked('npm test -- -u')).status).not.toBe('reused');
  }, 30_000);

  it('runs again when a check of 2000 characters is typed with more words past them', async () => {
    const long = `npm test -- ${'a'.repeat(1988)}`;
    const { asked } = await failedOnce({ command: long });
    expect(long).toHaveLength(2000);
    expect((await asked(long)).status, 'the check as it ran').toBe('reused');
    expect((await asked(`${long} -u`)).status).not.toBe('reused');
  }, 30_000);

  it('runs again when the package script is run with an environment assignment before it', async () => {
    const { asked } = await failedOnce({ command: 'node suite.mjs' }, { 'package.json': '{"scripts":{"test":"node suite.mjs"}}' });
    expect((await asked('npm test')).status, 'the bare package script is the check').toBe('reused');
    expect((await asked('CI= npm test')).status).not.toBe('reused');
    expect((await asked('UPDATE_SNAPSHOTS=1 npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs again from a folder below the worktree the check ran from', async () => {
    const { dir, asked } = await failedOnce({}, { 'sub/b.txt': 'b\n' });
    expect((await asked('npm test')).status, 'the worktree itself carries').toBe('reused');
    expect((await asked('npm test', join(dir, 'sub'))).status).not.toBe('reused');
  }, 30_000);

  it("carries to the worktree's top from a claim made in a subfolder, and runs there in the subfolder, whose package script differs", async () => {
    const packages = { 'package.json': '{"scripts":{"test":"node suite.mjs"}}', 'sub/package.json': '{"scripts":{"test":"node other.mjs"}}' };
    const { dir, asked } = await failedOnce({ command: 'node suite.mjs' }, packages, 'sub');
    expect((await asked('npm test')).status, "the check ran at the checkout's root, the worktree's top").toBe('reused');
    expect((await asked('npm test', join(dir, 'sub'))).status).not.toBe('reused');
  }, 30_000);

  it("runs again from a claim made in a subfolder once an install at the worktree's top changed", async () => {
    const { dir, asked } = await failedOnce({}, { '.gitignore': 'node_modules/\n', 'sub/b.txt': 'b\n' }, 'sub');
    mkdirSync(join(dir, 'node_modules', 'dep'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', 'dep', 'package.json'), '{"version":"2.0.0"}');
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it("carries from a claim whose definition's checks joined an early claim that had none to run", async () => {
    const { asked } = await failedOnce({}, {}, '', {}, { joins: false, then: () => undefined });
    expect((await asked('npm test')).status).toBe('reused');
  }, 30_000);

  it('runs again once the installs go back to what an early claim read before its joined checks ran on others', async () => {
    const dep = (dir: string, version: string) => writeFileSync(join(dir, 'node_modules', 'dep', 'package.json'), `{"version":"${version}"}`);
    const { dir, asked } = await failedOnce({}, { '.gitignore': 'node_modules/\n', 'node_modules/dep/package.json': '{"version":"1.0.0"}' }, '', {}, { joins: true, then: (at) => dep(at, '2.0.0') });
    dep(dir, '1.0.0');
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a release check pinned to a commit of its own again on an unchanged tree', async () => {
    const { asked } = await failedOnce({ commit: 'c1' });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it("runs a check whose prerequisite failed, so it never ran, on an unchanged tree", async () => {
    const { asked } = await failedOnce({ prerequisite: { outcome: 'failed', cause: 'the merge with main has conflicts' } });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a check of what no file holds again on an unchanged tree', async () => {
    const { asked } = await failedOnce({ fresh: true });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a check the gate stopped at its deadline again on an unchanged tree', async () => {
    const { asked } = await failedOnce({}, {}, '', {}, undefined, { outcome: 'overran', cause: { cause: 'deadline' } });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a check that overran with no cause recorded again on an unchanged tree', async () => {
    const { asked } = await failedOnce({}, {}, '', {}, undefined, { outcome: 'overran' });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a check whose failed run the gate stopped at its deadline again on an unchanged tree', async () => {
    const { asked } = await failedOnce({}, {}, '', {}, undefined, { cause: { cause: 'deadline' } });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a check the gate stopped at its memory cap again on an unchanged tree', async () => {
    const { asked } = await failedOnce({}, {}, '', {}, undefined, { cause: { cause: 'memory' } });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a seeded check, read on a held-out seed, again on an unchanged tree', async () => {
    const { asked } = await failedOnce({ seeded: true });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a journey check on its warm stack again on an unchanged tree', async () => {
    const { asked } = await failedOnce({ depth: 'journey' }, {}, '', { stacked: () => true });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);

  it('runs a timing check again on an unchanged tree', async () => {
    const { asked } = await failedOnce({ timing: true });
    expect((await asked('npm test')).status).not.toBe('reused');
  }, 30_000);
});

describe('the expected time each run of a check records (#29)', () => {
  it("gives a fix check's run on the merge base the expected time its check declares", async () => {
    const starts: Parameters<GateOptions['start']>[0][] = [];
    const fix = { ...check, on_base: 'fails' as const, expected_ms: 34_000 };
    let service: ReturnType<GateOptions['checkouts']> | undefined;
    const { dir, ends, gate, stop, ended } = gateOn([fix], { raw: async () => [], checkouts: () => service!, start: async (r) => { starts.push(r); return `run${starts.length}`; } });
    service = { ...checkoutsOf(dir), baseCheckout: async () => ({ dir, commit: 'base', standIns: [] }) } as unknown as ReturnType<GateOptions['checkouts']>;
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    ended('run1', 'passed', '');
    await until(() => starts.length > 1);
    expect(starts.map((r) => [r.commit, r.expected_ms]), 'the slow run and its run on the merge base each carry the declared 34 s').toEqual([['snap1', 34_000], ['base', 34_000]]);
  }, 30_000);

  it("gives a journey's slow run its stack's start as well, and counts it so while the run is still to start", async () => {
    const starts: Parameters<GateOptions['start']>[0][] = [];
    const journey = { ...check, check: 'journey', depth: 'journey' as const, expected_ms: 4_000 };
    let started = (): void => undefined;
    const { gate, stop } = gateOn([journey], { raw: async () => [], stackStart: async () => 90_000, start: (r) => new Promise<string>((done) => { starts.push(r); started = () => done('run1'); }) });
    expect((await stop('claim:A')).slow).toEqual(['journey']);
    await gate.turnEnded('claim:A');
    await until(() => starts.length > 0);
    expect(gate.slowStarting('claim:A'), 'about to start, it is counted with its 94 s').toEqual([{ check: 'journey', about_s: 94 }]);
    started();
    expect(starts.map((r) => r.expected_ms), 'its run records the 4 s it takes and the 90 s its stack needs to start').toEqual([94_000]);
  }, 30_000);

  it("gives a journey's fresh-stack run after an uncounted one every start step, as nothing kept is reused", async () => {
    const starts: Parameters<GateOptions['start']>[0][] = [];
    const journey = { ...check, check: 'journey', depth: 'journey' as const, expected_ms: 4_000 };
    const stackStart = async (_folder: string, _worktree: string, want?: { fresh?: boolean }) => (want?.fresh ? 90_000 : 3_000);
    const { ends, gate, stop, ended } = gateOn([journey], { raw: async () => [], stackStart, start: async (r) => { starts.push(r); return `run${starts.length}`; } });
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    ended('run1', 'uncounted', '');
    await until(() => starts.length > 1);
    expect(starts.map((r) => r.expected_ms), 'the warm stack starts in 3 s, the fresh one in the 90 s every step takes').toEqual([7_000, 94_000]);
  }, 30_000);

  it("gives a journey's run on the merge base the start its base stack needs", async () => {
    const starts: Parameters<GateOptions['start']>[0][] = [];
    const journey = { ...check, check: 'journey', depth: 'journey' as const, on_base: 'fails' as const, expected_ms: 4_000 };
    const stackStart = async (_folder: string, _worktree: string, want?: { base?: boolean }) => (want?.base ? 2_000 : 3_000);
    let service: ReturnType<GateOptions['checkouts']> | undefined;
    const { dir, ends, gate, stop, ended } = gateOn([journey], { raw: async () => [], stackStart, checkouts: () => service!, start: async (r) => { starts.push(r); return `run${starts.length}`; } });
    service = { ...checkoutsOf(dir), baseCheckout: async () => ({ dir, commit: 'base', standIns: [] }) } as unknown as ReturnType<GateOptions['checkouts']>;
    await stop('claim:A');
    await gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    ended('run1', 'passed', '');
    await until(() => starts.length > 1);
    expect(starts.map((r) => [r.commit, r.expected_ms]), "the base run's stack, on the head run's install, starts in 2 s").toEqual([['snap1', 7_000], ['base', 6_000]]);
  }, 30_000);
});

describe('a result a newer claim on the same tree reuses (#29)', () => {
  const EMPTY = createHash('sha256').update('').digest('hex');
  const passedOnce = async (approved: string) => {
    const { dir, ends, gate } = gateOn([check]);
    const stopWith = (claim: string, bytes: string) => gate.stop({ session: 'S', claim, task: 'task:1', cwd: dir, base: 'b', requirements: [], checks: [{ ...check, approved: bytes }], stopAt: Date.now() });
    await stopWith('claim:A', approved);
    await gate.turnEnded('claim:A');
    await until(() => ends.has('run1'));
    gate.recorded('run1', {
      run: 'run1', outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null, exit: { code: 0, signal: null, cause: 'exit' },
      output: { stdout: '', stderr: '', sha256: { stdout: EMPTY, stderr: EMPTY } }, attempts: [], seeded: [], contract: null,
    } as unknown as RecordedRun);
    ends.get('run1')!('passed');
    await until(() => gate.verdictOf('claim:A')?.checks[0]?.outcome === 'PASS');
    expect(gate.verdictOf('claim:A')?.checks[0]?.outcome, "the older bytes' run passed").toBe('PASS');
    return { ends, gate, stopWith };
  };

  it("runs a check again when its approved bytes changed under the same name, and carries nothing the older bytes ran", async () => {
    const { ends, gate, stopWith } = await passedOnce('sha-of-the-first-bytes');
    expect((await stopWith('claim:B', 'sha-of-the-approved-change')).changed, 'the same tree stopped again').toBe(false);
    await gate.turnEnded('claim:B');
    await until(() => ends.has('run2'));
    expect([ends.has('run2'), gate.verdictOf('claim:B')?.checks[0]?.outcome], "the check's approved bytes changed, so the older bytes' pass is not evidence for it").toEqual([true, 'pending']);
  }, 30_000);

  it('carries a check whose approved bytes are unchanged to a newer claim on the same tree', async () => {
    const { ends, gate, stopWith } = await passedOnce('sha-of-the-bytes');
    await stopWith('claim:B', 'sha-of-the-bytes');
    await gate.turnEnded('claim:B');
    await until(() => gate.verdictOf('claim:B')?.checks[0]?.outcome === 'PASS');
    const b = gate.verdictOf('claim:B')?.checks[0];
    expect([ends.has('run2'), b?.outcome, b?.counted], 'the same check on the same tree carries its pass').toEqual([false, 'PASS', ['run1']]);
  }, 30_000);
});
