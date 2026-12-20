import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, symlinkSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { afterAll } from 'vitest';
import { REPO, stopHub, type Ev, type Hub } from '../29/h-d.ts';
import { issueOf, requirement, waitUntil, World, type Line } from '../1332/helpers.ts';

export const MIN = 60_000;
export const HELD = 100;
export const CLOCK = 101;
export const SCOPE = 'work through #100 and #101 with Claude Code, one at a time';
export const COMMAND = 'cargo build -p deep-js-list';
export const LISTER = 'deep-js-list';
const CLOCK_CHECK = '.deepbuild/checks/i101-exit.sh';
const CLOCK_CHECK_BYTES = `node -e "process.exit(require('node:fs').readFileSync('src/i101.txt', 'utf8').includes('BROKEN') ? 1 : 0)"\n`;
const SKIPPED_AT_TOP = new Set(['.git', 'packages', 'node_modules', 'target']);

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

function mirrorModules(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) {
    const source = join(from, entry);
    const stat = lstatSync(source);
    if (entry.startsWith('@') && stat.isDirectory()) { mirrorModules(source, join(to, entry)); continue; }
    const link = stat.isSymbolicLink() ? readlinkSync(source) : undefined;
    const workspace = link !== undefined && !isAbsolute(link) && resolve(from, link).startsWith(join(REPO, 'packages'));
    symlinkSync(workspace ? link : source, join(to, entry));
  }
}

export function codeWithoutLister(at: string): string {
  mkdirSync(at);
  for (const entry of readdirSync(REPO)) if (!SKIPPED_AT_TOP.has(entry)) symlinkSync(join(REPO, entry), join(at, entry));
  for (const pkg of readdirSync(join(REPO, 'packages'))) {
    const from = join(REPO, 'packages', pkg);
    const to = join(at, 'packages', pkg);
    if (!lstatSync(from).isDirectory()) { mkdirSync(join(at, 'packages'), { recursive: true }); symlinkSync(from, to); continue; }
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from)) {
      if (entry === 'dist') cpSync(join(from, entry), join(to, entry), { recursive: true });
      else if (entry === 'node_modules') mirrorModules(join(from, entry), join(to, entry));
      else symlinkSync(join(from, entry), join(to, entry));
    }
  }
  mirrorModules(join(REPO, 'node_modules'), join(at, 'node_modules'));
  const built = join(REPO, 'target', 'debug');
  mkdirSync(join(at, 'target', 'debug'), { recursive: true });
  for (const entry of readdirSync(built)) if (!entry.startsWith(LISTER)) symlinkSync(join(built, entry), join(at, 'target', 'debug', entry));
  for (const helper of ['deep-hook', 'deep-evidence']) if (!existsSync(join(at, 'target', 'debug', helper))) throw Error(`BLOCKED: ${helper} is not built at ${join(built, helper)} (cargo build --locked -p ${helper})`);
  if (existsSync(join(at, 'target', 'debug', LISTER))) throw Error(`BLOCKED: the code root ${at} still holds ${LISTER}`);
  return at;
}

async function hubFrom(w: World, code: string): Promise<Hub> {
  const child = spawn(process.execPath, [join(code, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: w.checkout, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: w.env() });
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
  if (asked.code !== 0 || typeof ask !== 'string') throw Error(`BLOCKED: deep work "${scope}" raised no approval: exit ${asked.code}, ${asked.stdout.slice(-600)} ${asked.stderr.slice(-600)}`);
  const created = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === ask), 60_000);
  const yes = ((created?.data.options ?? []) as { id: string; decision?: string }[]).find((x) => x.decision === 'allow');
  if (!yes) throw Error(`BLOCKED: ${ask} offers no yes: ${JSON.stringify(created?.data ?? null).slice(0, 600)}`);
  const answered = await w.deep(['inbox', 'answer', ask, yes.id]);
  if (answered.code !== 0) throw Error(`BLOCKED: deep inbox answer ${ask} ${yes.id}: exit ${answered.code}, ${answered.stderr.slice(-600)}`);
  return ask;
}

const said = (e: Ev): string => JSON.stringify(e.data);
export const newestState = (events: readonly Ev[], n: number): Ev | undefined => events.filter((e) => e.kind === 'work.state' && issueOf(e.data) === n).at(-1);

export interface Scene { w: World; code: string; approval: string; held: string; clockLanded: boolean }

export async function scene(): Promise<Scene> {
  const w = await World.open({ issues: [{}, { requirements: [requirement('R1', `the shop does ${CLOCK}`, CLOCK_CHECK)] }] });
  await stopHub(w.hub);
  w.write(w.work, { [CLOCK_CHECK]: CLOCK_CHECK_BYTES });
  await w.git(w.work, 'add', '-A');
  await w.git(w.work, 'commit', '-q', '-m', `Check #${CLOCK} by its exit status`);
  await w.git(w.work, 'push', '-q', 'origin', 'main');
  await w.git(w.checkout, 'pull', '-q', '--ff-only', 'origin', 'main');
  const code = codeWithoutLister(join(w.tmp, 'code'));
  w.hub = await hubFrom(w, code);
  const approval = await approved(w, SCOPE);

  const missing = new RegExp(`no ${LISTER} is built under \\S*/code/target`);
  const held = await waitUntil(async () => {
    const events = await w.events();
    const claims = new Set(events.filter((e) => e.kind === 'landing.made' && issueOf(e.data) === HELD && e.data.outcome === 'BLOCKED').map((e) => e.data.claim));
    return events.find((e) => e.kind === 'verdict.made' && claims.has(e.data.claim) && e.data.outcome === 'BLOCKED' && missing.test(said(e)));
  }, 20 * MIN, 2000);
  if (!held) {
    const verdicts = (await w.events()).filter((e) => e.kind === 'verdict.made' || e.kind === 'landing.made').map((e) => `${e.kind} ${said(e).slice(0, 500)}`).slice(-6);
    throw Error(`BLOCKED: #${HELD}'s landing never read BLOCKED on ${LISTER} missing under the code root's target: ${verdicts.join(' | ') || 'no verdict'}`);
  }
  const clockLanded = (await waitUntil(async () => newestState(await w.events(), CLOCK)?.data.word === 'PASS', 30 * MIN, 2000)) === true;
  return { w, code, approval, held: said(held), clockLanded };
}
