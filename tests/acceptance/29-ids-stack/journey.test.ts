// #29.3b6733d9 through the hub's own flow: a real `deep hub run`, a Claude Code session driven through the real
// deep-hook binary (tests/acceptance/29/h-d.ts, the suite's harness), the agent's own `deep env up` dev server in its
// worktree through the CLI, a green stop on claim A that ends the turn and starts a slow journey, and the next turn's
// edit of src/cart.ts in the worktree while that journey runs. The record is read back through the hub's socket.
//
// The environment is the worktree's `.deepbuild/done.yaml` `environment:` block, as env-local (the shipped provider)
// reads it from the run's checkout. The planted environments are written there: their `up` command changes its working
// folder to the live worktree before it starts the app, which is how an environment that "starts from the worktree"
// behaves. The app answers /total with the total src/cart.ts holds in its working folder at each request, so it
// "reloads" on an edit; the journey reads /total once, 15 s after it starts, and passes only on "$18.00".
import { afterAll, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allEvents, childEnv, cleanup, CLI, draftFor, expectTask, lockedFor, makeWorld, NODE, parseObject, req, run, Session, settle, shown, startHub, stopHub,
  type Draft, type Ev, type Hub, type Ran, type Requirement, type World,
} from '../29/h-d.ts';
import { commitFiles } from '../29/helpers.ts';

afterAll(cleanup);

const ASK = 'Show the cart total on the checkout page.';
const NEXT = 'Round the cart total up to the next cent.';
const JOURNEY = '.deepbuild/checks/cart-journey.sh';

/** Which tree the done.yaml's `up` starts the app from: the run's own folder, the worktree always, or the worktree until the test flips its mode file. */
type Planted = 'none' | 'worktree-always' | 'worktree-first';

const SERVER = [
  "const http = require('node:http');",
  "const fs = require('node:fs');",
  'http.createServer((req, res) => {',
  "  if (req.url === '/health') { res.end('ok'); return; }",
  "  if (req.url === '/total') { const m = /'(\\$[0-9.]+)'/.exec(fs.readFileSync('src/cart.ts', 'utf8')); res.end(m ? m[1] : 'none'); return; }",
  '  res.statusCode = 404; res.end();',
  "}).listen(Number(process.env.APP_PORT), '127.0.0.1');",
  '',
].join('\n');

const JOURNEY_BYTES = [
  '#!/bin/sh',
  '# Journey: the checkout page shows the cart total $18.00.',
  'sleep 15',
  'node -e "fetch(\'http://127.0.0.1:\' + process.env.APP_PORT + \'/total\').then((r) => r.text()).then((t) => { console.log(\'cart total \' + t); process.exit(t === \'\\$18.00\' ? 0 : 1); }, (e) => { console.log(\'no answer: \' + e.message); process.exit(1); })"',
  '',
].join('\n');

const sq = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;

function upCommand(planted: Planted, w: World): string {
  if (planted === 'none') return 'exec node server.cjs';
  if (planted === 'worktree-always') return `cd ${sq(w.repo)} && exec node server.cjs`;
  return `if [ "$(cat ${sq(join(w.tmp, 'mode'))})" = worktree ]; then cd ${sq(w.repo)} || exit 1; fi; exec node server.cjs`;
}

const doneYaml = (up: string): string => [
  'environment:',
  `  up: ${JSON.stringify(up)}`,
  '  ports: [APP_PORT]',
  '  ready:',
  '    http: "http://127.0.0.1:${APP_PORT}/health"',
  '    within: 30',
  '',
].join('\n');

const drafts = (): Draft[] => [
  draftFor(ASK, {
    requirements: [{ ...req('R1', 'the checkout page shows the cart total $18.00', { check: JOURNEY, depth: 'journey', on_base: 'passes' }), expected_ms: 60_000, deadline_ms: 120_000 } as Requirement],
    deliverables: ['src/cart.ts'],
  }),
  draftFor(NEXT, { requirements: [req('R1', 'the cart total is rounded up to the next cent')], deliverables: ['src/cart.ts'] }),
];

async function total(port: number): Promise<string> {
  try {
    return await (await fetch(`http://127.0.0.1:${port}/total`)).text();
  } catch (error) {
    return `no answer: ${(error as Error).message}`;
  }
}

const isJourney = (e: Ev): boolean => e.kind === 'run.finished' && e.data.check === JOURNEY;
const journeyVerdicts = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'verdict.made' && Array.isArray(e.data.requirements) && e.data.requirements.some((q: { check?: string }) => q.check === JOURNEY));
const text = (e: Ev | undefined): string => JSON.stringify(e?.data ?? null);

/** What the hub did after the stop, for a failure message: the stop's reply, the kinds it wrote, and the claim's, lane, run, stack, process, verdict and refusal events. */
function diagnosis(events: readonly Ev[], stopPos: number, reply: Ran, hub: Hub): string {
  const after = events.filter((e) => e.log_pos > stopPos);
  const kinds = new Map<string, number>();
  for (const e of after) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
  const telling = after.filter((e) => /^(claim|run|stack|process|verdict|lane|check|hold|slow|queue|stop|agent\.stop|reading|open_item|seed)/.test(e.kind) || /refus|BLOCKED|never came up|cause/i.test(JSON.stringify(e.data ?? {})));
  const lines = telling.slice(-40).map((e) => `${e.kind}#${e.log_pos} ${JSON.stringify(e.data ?? null).slice(0, 500)}`);
  return [
    `The stop's reply: ${shown(reply)}.`,
    `Event kinds after the stop: ${[...kinds].map(([k, n]) => `${k}×${n}`).join(', ') || 'none'}.`,
    `Its claim, lane, run, stack, process, verdict and refusal events: ${lines.join(' | ') || 'none'}.`,
    `The hub's stderr: ${JSON.stringify(hub.stderr().slice(-1500))}.`,
  ].join(' ').slice(0, 12_000);
}

interface Scene { w: World; runs: Ev[]; served: (run: Ev) => Ev | undefined; verdict: Ev | undefined; devBefore: string; devAfter: string; editedAt: number; events: Ev[] }

/** The whole flow, on a hub of its own: setup that can't be made is BLOCKED, never an assertion. */
async function scene(planted: Planted, runsWanted: number): Promise<Scene> {
  const w = makeWorld({ drafts: drafts() });
  if (planted === 'worktree-first') writeFileSync(join(w.tmp, 'mode'), 'worktree\n');
  commitFiles(w.repo, {
    'src/cart.ts': "export const total = '$18.00';\n",
    'server.cjs': SERVER,
    '.deepbuild/done.yaml': doneYaml(upCommand(planted, w)),
    [JOURNEY]: JOURNEY_BYTES,
  }, 'the checkout page');
  const hub: Hub = await startHub(w);
  const env = childEnv(w.home);
  try {
    const s = new Session(w);
    await s.start();
    // The agent's own dev server, in its worktree.
    const up = await run(NODE, [CLI, 'env', 'up', '--json'], { cwd: w.repo, env, timeoutMs: 120_000 });
    const port = Number(parseObject(up.stdout.trim().split('\n').at(-1) ?? '')?.ports?.APP_PORT);
    if (up.code !== 0 || !Number.isInteger(port)) throw Error(`BLOCKED: the worktree's deep env up must come up: ${shown(up)}`);
    const devBefore = await total(port);
    if (devBefore !== '$18.00') throw Error(`BLOCKED: the worktree's dev server must show $18.00 before the edit, not ${devBefore}`);

    // Claim A: a turn that did work, its definition locked, a green stop whose reply ends the turn.
    await s.typed(ASK);
    await s.read('src/cart.ts');
    await s.edit('src/cart.ts', 'export const total', "// The cart's total, in dollars.\nexport const total");
    let events = await settle(hub, (ev) => { try { return lockedFor(ev, expectTask(ev, s, ASK, 'setup:')).length > 0; } catch { return false; } }, 60_000);
    const ref = expectTask(events, s, ASK, 'setup:');
    if (!lockedFor(events, ref).length) throw Error(`BLOCKED: the definition handed for "${ASK}" must lock before the stop`);
    const stopPos = events.at(-1)!.log_pos;
    const reply = await s.stop('Done.');

    // The slow journey's stack comes up once the turn has ended.
    // Waits for the stack, or for anything that says the journey won't get one: its run's end, or a verdict.
    events = await settle(hub, (ev) => ev.some((e) => e.log_pos > stopPos && (e.kind === 'stack.served' || isJourney(e) || e.kind === 'verdict.made')), 240_000);
    expect(events.some((e) => e.kind === 'stack.served' && e.log_pos > stopPos), `#29.3b6733d9: the green stop on claim A, whose reply ends the turn, must start its slow journey on a stack: no stack.served after the stop. ${diagnosis(events, stopPos, reply, hub)}`).toBe(true);
    if (planted === 'worktree-first') writeFileSync(join(w.tmp, 'mode'), 'checkout\n');

    // The next turn, while the journey runs: the agent edits src/cart.ts in its worktree and its dev server reloads.
    await s.typed(NEXT);
    await s.read('src/cart.ts');
    await s.edit('src/cart.ts', "'$18.00'", "'$18.01'");
    const editedAt = Date.now();
    const devAfter = await total(port);
    if (devAfter !== '$18.01') throw Error(`BLOCKED: the worktree's dev server must reload to $18.01 after the edit, not ${devAfter}`);

    // Until the journey's runs have ended and a verdict on them followed.
    events = await settle(hub, (ev) => {
      const runs = ev.filter(isJourney);
      const last = runs.at(-1);
      return runs.length >= runsWanted && last !== undefined && journeyVerdicts(ev).some((v) => v.log_pos > last.log_pos);
    }, 300_000);
    const runs = events.filter(isJourney);
    if (runs[0] && runs[0].ts < editedAt) throw Error(`BLOCKED: the journey's first run ended before the worktree's edit, so it says nothing of the tree it served: ${text(runs[0])}`);
    const served = (r: Ev): Ev | undefined => events.find((e) => e.kind === 'stack.served' && (e.subject === r.subject || e.data.run === r.data.run));
    await run(NODE, [CLI, 'env', 'down', '--json'], { cwd: w.repo, env, timeoutMs: 60_000 });
    events = await allEvents(hub);
    return { w, runs, served, verdict: journeyVerdicts(events).at(-1), devBefore, devAfter, editedAt, events };
  } finally {
    await stopHub(hub);
  }
}

const within = (path: string, tree: string): boolean => path === tree || path.startsWith(`${tree}/`);

describe('#29.3b6733d9 a journey\'s stack serves the claim\'s own checkout, as the core reads it from the supervisor\'s records', () => {
  it('#29.3b6733d9 the slow journey runs on a stack started from A\'s checkout, reads $18.00 while the worktree shows $18.01, and records A\'s tree as served', async () => {
    const { w, runs, served, verdict, events } = await scene('none', 1);
    expect(runs.map((r) => r.data.outcome), `the journey's runs: ${runs.map(text).join('; ')}`).toEqual(['passed']);
    const s = served(runs[0]!);
    expect(s, `the journey's run must record the stack it was served by: ${text(runs[0])}`).toBeDefined();
    const checkout = String(s!.data.checkout);
    expect(within(checkout, w.repo), `the stack must be started from A's checkout, never the live worktree ${w.repo}: ${text(s)}`).toBe(false);
    // The supervisor's own record of the app: a process started in A's checkout.
    expect(events.some((e) => e.kind === 'process.starting' && typeof e.data.cwd === 'string' && within(e.data.cwd, checkout) && e.log_pos < s!.log_pos), `a process.starting in A's checkout ${checkout} before the stack served`).toBe(true);
    expect(verdict?.data.outcome, text(verdict)).toBe('PASS');
  }, 600_000);

  it('#29.3b6733d9 a stack a planted environment started from the live worktree leaves the run uncounted, naming the process\'s working folder and the worktree; the next run, on a stack from A\'s checkout with no kept product, counts', async () => {
    const { w, runs, served, verdict } = await scene('worktree-first', 2);
    expect(runs.map((r) => r.data.outcome), `the journey's runs: ${runs.map(text).join('; ')}`).toEqual(['uncounted', 'passed']);
    const why = (runs[0]!.data.findings as string[]).join(' ');
    expect(why, 'the uncounted run names the app process').toMatch(/process/);
    expect(why, 'the uncounted run names the working folder and the worktree').toContain(w.repo);
    const first = served(runs[0]!);
    const second = served(runs[1]!);
    expect(second, `the second run's stack: ${text(runs[1])}`).toBeDefined();
    expect(within(String(second!.data.checkout), w.repo), `the next run's stack is started from A's checkout: ${text(second)}`).toBe(false);
    expect(second!.data.stack, 'the next run gets a stack with no kept product: a new stack, not the one that served the worktree').not.toBe(first?.data.stack);
    expect(verdict?.data.outcome, text(verdict)).toBe('PASS');
    const counted = (verdict!.data.requirements as { check: string; runs: { counted: string[] } }[]).find((q) => q.check === JOURNEY)!.runs.counted;
    expect(counted.some((c) => c.includes(String(runs[0]!.data.run))), `the uncounted run is never counted: ${JSON.stringify(counted)}`).toBe(false);
  }, 600_000);

  it('#29.3b6733d9 a planted environment that always starts from the worktree leaves the retry missing and the check BLOCKED, naming the process\'s working folder, never INCONCLUSIVE, PASS or FAIL', async () => {
    const { w, runs, verdict } = await scene('worktree-always', 2);
    expect(runs.map((r) => r.data.outcome), `the journey's runs: ${runs.map(text).join('; ')}`).toEqual(['uncounted', 'missing']);
    expect((runs[0]!.data.findings as string[]).join(' ')).toContain(w.repo);
    expect((runs[1]!.data.findings as string[]).join(' ')).toContain(w.repo);
    expect(['INCONCLUSIVE', 'PASS', 'FAIL']).not.toContain(verdict?.data.outcome);
    expect(verdict?.data.outcome, text(verdict)).toBe('BLOCKED');
    expect(text(verdict), 'the BLOCKED verdict names the process\'s working folder').toContain(w.repo);
  }, 600_000);
});
