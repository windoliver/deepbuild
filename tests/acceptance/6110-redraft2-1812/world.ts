import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { stopHub, type Ev, type Hub } from '../29/h-d.ts';
import { issueOf } from '../1332/helpers.ts';
import { codeWithoutLister, LISTER } from '../6061/world.ts';
import { deliverable, MIN, requirement, taskCheck, waitUntil, World, type Line, type Task } from '../1347-redraft-1812/helpers.ts';

export { COMMAND } from '../6061/world.ts';
export { MIN };
export const SCOPE = (held: Task, clock: Task): string => `work through #${held.n} and #${clock.n} with Claude Code, one at a time`;
const clockCheck = (n: number): string => `.deepbuild/checks/i${n}-exit.sh`;
const clockCheckBytes = (n: number): string => `node -e "process.exit(require('node:fs').readFileSync('${deliverable(n)}', 'utf8').includes('BROKEN') ? 1 : 0)"\n`;

const hubs: Hub[] = [];
afterAll(async () => {
  for (const hub of hubs.splice(0)) {
    const below = descendants(hub.pid);
    await stopHub(hub);
    for (const pid of below) try { process.kill(pid, 'SIGKILL'); } catch { }
  }
}, 120_000);

function descendants(root: number): number[] {
  const table = spawnSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).stdout.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number) as [number, number]);
  const out: number[] = [];
  const walk = (p: number): void => { for (const [pid, ppid] of table) if (ppid === p && !out.includes(pid)) { out.push(pid); walk(pid); } };
  walk(root);
  return out;
}

async function hubFrom(w: World, code: string): Promise<Hub> {
  const child = spawn(process.execPath, [join(code, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: w.tmp, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: w.env() });
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((done) => child.on('exit', () => done()));
  const ready = await new Promise<Line | undefined>((done) => {
    // deadline: a hub that neither says it is ready nor exits under this machine's load
    const deadline = setTimeout(() => done(undefined), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      const at = out.indexOf('\n');
      if (at < 0) return;
      clearTimeout(deadline);
      try { done(JSON.parse(out.slice(0, at)) as Line); } catch { done(undefined); }
    });
    void exit.then(() => { clearTimeout(deadline); done(undefined); });
  });
  if (ready?.ready !== true) {
    if (child.pid) try { process.kill(child.pid, 'SIGKILL'); } catch { }
    throw Error(`BLOCKED: the hub from the code root ${code} did not start: ${out.slice(0, 400)} ${err.slice(-800)}`);
  }
  const hub: Hub = { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
  hubs.push(hub);
  return hub;
}

async function approved(w: World, scope: string): Promise<string> {
  const asked = await w.run(scope);
  const ask = asked.json?.ask;
  if (asked.code !== 0 || typeof ask !== 'string') throw Error(`BLOCKED: deep work "${scope}" --json raised no approval: exit ${asked.code}, ${asked.stdout.slice(-600)} ${asked.stderr.slice(-600)}`);
  const created = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === ask), 60_000);
  const yes = ((created?.data.options ?? []) as { id: string; decision?: string }[]).find((x) => x.decision === 'allow');
  if (!yes) throw Error(`BLOCKED: ${ask} offers no yes: ${JSON.stringify(created?.data ?? null).slice(0, 600)}`);
  const answered = await w.deep(['inbox', 'answer', ask, yes.id]);
  if (answered.code !== 0) throw Error(`BLOCKED: deep inbox answer ${ask} ${yes.id}: exit ${answered.code}, ${answered.stderr.slice(-600)}`);
  return ask;
}

const said = (e: Ev): string => JSON.stringify(e.data);
export const newestState = (events: readonly Ev[], n: number): Ev | undefined => events.filter((e) => e.kind === 'work.state' && issueOf(e.data) === n).at(-1);

export interface Scene { w: World; held: Task; clock: Task; approval: string; verdict: string; clockFinished: boolean }

export async function scene(): Promise<Scene> {
  const w = await World.open({ topic: 'Client report', forge: 'unreachable' });
  const entered = await w.enter([
    { title: 'Write the client report summary', criteria: ['The client report has a summary'] },
    { title: 'Write the client report appendix', criteria: ['The client report has an appendix'] },
  ]);
  if (entered.failures.length) throw Error(`BLOCKED: ${entered.failures.join('; ')}`);
  const [held, clock] = entered.tasks as [Task, Task];
  const own = taskCheck(held.n);
  const { missing } = await w.prepare({
    requirements: (t) => [requirement('R1', t.spec.criteria[0]!, t.n === held.n ? own.path : clockCheck(t.n))],
    files: { ...own.files, [clockCheck(clock.n)]: clockCheckBytes(clock.n) },
  });
  if (missing.length) throw Error(`BLOCKED: ${missing.join('; ')}`);
  await stopHub(w.hub);
  w.hub = await hubFrom(w, codeWithoutLister(join(w.tmp, 'code')));
  const approval = await approved(w, SCOPE(held, clock));

  const unbuilt = new RegExp(`no ${LISTER} is built under \\S*/code/target`);
  const blocked = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'verdict.made' && e.data.outcome === 'BLOCKED' && unbuilt.test(said(e))), 20 * MIN, 2000);
  if (!blocked) {
    const verdicts = (await w.events()).filter((e) => e.kind === 'verdict.made').map((e) => said(e).slice(0, 500)).slice(-6);
    throw Error(`BLOCKED: #${held.n}'s merge with the workspace's main never read BLOCKED on ${LISTER} missing under the code root's target: ${verdicts.join(' | ') || 'no verdict'}`);
  }
  const clockFinished = (await waitUntil(async () => newestState(await w.events(), clock.n)?.data.word === 'PASS', 30 * MIN, 2000)) === true;
  return { w, held, clock, approval, verdict: said(blocked), clockFinished };
}
