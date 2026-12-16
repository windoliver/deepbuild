import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  askNamed, BEHAVIOR, childEnv, claimsOf, cleanup, CLI, control, decision, FLAG, git, lockedFor, makeWorld, NODE, R1, replyText, run, Session, settle, startHub, stopHub, taskOf, trustRepo,
  verdictsOf, type Ev,
} from '../../../tests/acceptance/322/helpers.ts';

afterEach(cleanup);

const SPEC = 'claims:\n  done:\n    checks: [crash, lint]\nchecks:\n  crash: { type: command, run: "./sendback-crash" }\n  lint: { type: command, run: "node -e 0" }\noutside:\n  checks: [crash]\n  build: "cc -g -O0 -o sendback-crash crash.c"\n';
const CRASH_C = '#include <stddef.h>\nstatic volatile int slot;\nvoid crash_here(volatile int *p) { *p = 1; }\nint main(void) { crash_here(&slot); return 0; }\n';
const specApproved = (events: readonly Ev[]): boolean => events.some((e) => e.kind === 'decision.created' && e.writer === 'core' && String(e.data.answer ?? '').startsWith('approved in'));

it('a stop sent back for a check that crashes carries the run\'s signal and frame, its smallest failing case', async () => {
  const w = makeWorld({ drafts: [{ ask: BEHAVIOR, requirements: [R1()], deliverables: [FLAG.file, 'crash.c'], budget: null }], spec: SPEC, files: { 'crash.c': CRASH_C } });
  await trustRepo(w, true);
  const hub = await startHub(w);
  try {
    const said = await control(hub, 'box.say', { words: `stop checking lint in ${basename(w.repo)}`, repo: w.repo }, 120_000);
    const answered = await run(NODE, [CLI, 'inbox', 'answer', String(said.ask), 'apply'], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
    expect(answered.code, answered.stderr).toBe(0);
    await settle(hub, (all) => specApproved(all) && !readFileSync(join(w.repo, '.deepbuild', 'done.yaml'), 'utf8').includes('lint]'), 120_000);
    git(w.tmp, w.repo, ['commit', '-q', '-m', 'the spec as approved', '--', '.deepbuild/done.yaml']);
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    await s.read(FLAG.file);
    const opened = await settle(hub, (e) => { const r = taskOf(askNamed(e, s, BEHAVIOR)); return r !== undefined && lockedFor(e, r).length > 0; }, 180_000);
    const ref = taskOf(askNamed(opened, s, BEHAVIOR))!;
    await s.edit(FLAG.file, FLAG.from, FLAG.to);
    await s.read('crash.c');
    await s.edit('crash.c', 'crash_here(&slot);', 'crash_here(NULL);');
    const stop = await s.stop('Done.');
    const failed = (all: readonly Ev[]): Ev | undefined => { const c = claimsOf(all, ref)[0]; return c ? verdictsOf(all, `claim:${c.id}`).filter((v) => v.data.outcome === 'FAIL').at(-1) : undefined; };
    const events = await settle(hub, (all) => failed(all) !== undefined, 120_000);
    const smallest = String(failed(events)?.data.smallest);
    const seen = `reply ${JSON.stringify(replyText(stop))}; verdicts ${JSON.stringify(claimsOf(events, ref).flatMap((c) => verdictsOf(events, `claim:${c.id}`).map((v) => [v.data.outcome, v.data.smallest])))}`;
    expect(decision(stop), seen).toBe('deny');
    expect(smallest, seen).toMatch(/killed by SIGSEGV at crash_here/);
    expect(replyText(stop)).toContain(smallest);
  } finally { await stopHub(hub); }
}, 300_000);

const HANG_SPEC = 'claims:\n  done:\n    checks: [stuck, lint]\nchecks:\n  stuck: { type: command, run: "node hang.js", deadline: 1m }\n  lint: { type: command, run: "node -e 0" }\n';

it('a check stopped at the deadline its spec states is sent back naming that deadline', async () => {
  const w = makeWorld({ drafts: [{ ask: BEHAVIOR, requirements: [R1()], deliverables: [FLAG.file, 'hang.js'], budget: null }], spec: HANG_SPEC, files: { 'hang.js': 'process.exit(0);\n' } });
  await trustRepo(w, true);
  const hub = await startHub(w);
  try {
    const said = await control(hub, 'box.say', { words: `stop checking lint in ${basename(w.repo)}`, repo: w.repo }, 120_000);
    const answered = await run(NODE, [CLI, 'inbox', 'answer', String(said.ask), 'apply'], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
    expect(answered.code, answered.stderr).toBe(0);
    await settle(hub, (all) => specApproved(all) && !readFileSync(join(w.repo, '.deepbuild', 'done.yaml'), 'utf8').includes('lint]'), 120_000);
    git(w.tmp, w.repo, ['commit', '-q', '-m', 'the spec as approved', '--', '.deepbuild/done.yaml']);
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    await s.read(FLAG.file);
    const opened = await settle(hub, (e) => { const r = taskOf(askNamed(e, s, BEHAVIOR)); return r !== undefined && lockedFor(e, r).length > 0; }, 180_000);
    const ref = taskOf(askNamed(opened, s, BEHAVIOR))!;
    await s.edit(FLAG.file, FLAG.from, FLAG.to);
    await s.read('hang.js');
    await s.edit('hang.js', 'process.exit(0);', 'setInterval(() => {}, 1000);');
    await s.stop('Done.');
    const failed = (all: readonly Ev[]): Ev | undefined => { const c = claimsOf(all, ref)[0]; return c ? verdictsOf(all, `claim:${c.id}`).filter((v) => v.data.outcome === 'FAIL').at(-1) : undefined; };
    const events = await settle(hub, (all) => failed(all) !== undefined, 240_000);
    const reasons = JSON.stringify(failed(events)?.data.reasons ?? claimsOf(events, ref).flatMap((c) => verdictsOf(events, `claim:${c.id}`).map((v) => [v.data.outcome, v.data.reasons])));
    expect(reasons).toMatch(/stuck: .*overran its deadline 60 s/);
  } finally { await stopHub(hub); }
}, 420_000);
