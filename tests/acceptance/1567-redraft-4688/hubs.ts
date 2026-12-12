import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SESSIONS = 100;
export const RUNS = 5;
const NODE = process.execPath;
const HUB_CODE = ['packages', 'adapters', 'contracts', 'package.json', 'package-lock.json'];
const HOOK_CODE = ['crates', 'adapters', 'vendor', '.cargo', 'Cargo.toml', 'Cargo.lock'];
const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (raw: string): Obj | undefined => {
  try {
    const v: unknown = JSON.parse(raw);
    return isObj(v) ? v : undefined;
  } catch {
    return undefined;
  }
};

const made: string[] = [];
function temp(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join('/tmp', prefix)));
  made.push(dir);
  return dir;
}

function cleanEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && key !== 'NODE_OPTIONS'));
}

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  return env;
}

const git = (args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).trim();

function mergeBase(): string {
  const run = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  const sha = (run.stdout ?? '').trim();
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) throw Error(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main): ${(run.stderr ?? '').trim()}`);
  return sha;
}

function changedSince(commit: string, paths: string[]): boolean {
  const diff = spawnSync('git', ['diff', '--quiet', commit, '--', ...paths], { cwd: REPO });
  return diff.status !== 0 || git(['ls-files', '--others', '--exclude-standard', '--', ...paths]) !== '';
}

function cargoHook(cwd: string, targetDir: string): string {
  const built = spawnSync('cargo', ['build', '--release', '--locked', '-q', '-p', 'deep-hook'], {
    cwd,
    env: { ...cleanEnv(), CARGO_TARGET_DIR: targetDir },
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    // deadline: a cold release build of deep-hook and its dependencies; a hang fails the suite instead of holding the lane
    timeout: 1_500_000,
  });
  const bin = join(targetDir, 'release', 'deep-hook');
  if (built.status !== 0 || !existsSync(bin)) throw Error(`BLOCKED: the release deep-hook in ${cwd} doesn't build (cargo exited ${built.status}): ${(built.stderr ?? '').slice(-2000)}`);
  spawnSync(bin, ['--version'], {
    stdio: 'ignore',
    // deadline: the first exec of a new binary is checked by macOS before it runs; a hang only fails the warm-up
    timeout: 60_000,
  });
  return bin;
}

interface Sides { commit: string; headRoot: string; headHook: string; baseRoot: string; baseHook: string; said: string }

export function buildSides(): Sides {
  const commit = mergeBase();
  if (!existsSync(join(REPO, 'packages/cli/dist/main.js'))) throw Error('BLOCKED: this checkout has no built hub: packages/cli/dist/main.js is missing (npm run build)');
  const headHook = cargoHook(REPO, process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'));
  const hubChanged = changedSince(commit, HUB_CODE);
  const hookChanged = changedSince(commit, HOOK_CODE);
  if (!hubChanged && !hookChanged) return { commit, headRoot: REPO, headHook, baseRoot: REPO, baseHook: headHook, said: `the merge base ${commit}: this checkout's hub and deep-hook code, built once for both sides` };
  const root = join(temp('d1567b-'), 'base');
  mkdirSync(root);
  execFileSync('/bin/sh', ['-c', 'git archive "$1" | tar -xf - -C "$2"', 'sh', commit, root], { cwd: REPO, stdio: 'pipe', maxBuffer: 64 << 20 });
  let baseRoot = REPO;
  if (hubChanged) {
    const folders = ['.', ...readdirSync(join(REPO, 'packages')).map((name) => join('packages', name))];
    for (const dir of folders) {
      if (existsSync(join(REPO, dir, 'node_modules')) && existsSync(join(root, dir))) cpSync(join(REPO, dir, 'node_modules'), join(root, dir, 'node_modules'), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    }
    const npm = spawnSync('npm', ['run', 'build', '--workspaces'], {
      cwd: root,
      env: cleanEnv(),
      encoding: 'utf8',
      maxBuffer: 256 << 20,
      // deadline: the merge base's TypeScript build; a hang fails the suite instead of holding the lane
      timeout: 900_000,
    });
    if (npm.status !== 0 || !existsSync(join(root, 'packages/cli/dist/main.js'))) throw Error(`BLOCKED: the merge base ${commit}'s hub doesn't build (npm exited ${npm.status}): ${(npm.stderr ?? '').slice(-2000)}`);
    baseRoot = root;
  }
  const baseHook = hookChanged ? cargoHook(root, join(REPO, 'target', 'redraft-1567-base')) : headHook;
  return { commit, headRoot: REPO, headHook, baseRoot, baseHook, said: `the merge base ${commit}: its ${hubChanged ? 'own hub' : 'hub code is this checkout\'s'} and ${hookChanged ? 'its own release deep-hook' : 'this checkout\'s release deep-hook'}` };
}

interface Session { id: string; cwd: string; transcript: string }

const VERSION = (() => {
  const facts = parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8'));
  const versions = facts && Array.isArray(facts.versions) ? facts.versions.filter((v): v is string => typeof v === 'string') : [];
  return versions[versions.length - 1] ?? '2.1.0';
})();

function session(home: string, cwd: string): Session {
  const id = randomUUID();
  const transcript = join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  const at = Date.now();
  const said = ['start the api and tell me which port it takes', 'It listens on port 4100 once PORT is set.', 'run the tests once more', 'All 42 tests pass.'];
  const lines = said.map((text, k) => {
    const role = k % 2 === 0 ? 'user' : 'assistant';
    const message = role === 'user' ? { role, content: text } : { role, model: 'claude-haiku-4-5', id: `msg_${k}`, type: 'message', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 2, output_tokens: 10 } };
    return JSON.stringify({ parentUuid: null, isSidechain: false, type: role, uuid: randomUUID(), timestamp: new Date(at + k * 1000).toISOString(), sessionId: id, cwd, version: VERSION, userType: 'external', entrypoint: 'cli', message });
  });
  writeFileSync(transcript, `${lines.join('\n')}\n`);
  return { id, cwd, transcript };
}

const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');

export interface Hub { name: string; home: string; work: string; env: NodeJS.ProcessEnv; hook: string; pid: number; child: ChildProcess; exit: Promise<void>; stderr: () => string; archived: Set<string>; heard: (() => void)[]; fault: string; feed?: net.Socket }

export async function startHub(name: string, root: string, hook: string): Promise<Hub> {
  const home = join(temp('d1567h-'), 'h');
  const work = join(home, 'work', 'repo');
  mkdirSync(work, { recursive: true });
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify({ reading: { after_sessions: 1_000_000 } })}\n`);
  const env = childEnv(home);
  const child = spawn(NODE, [join(root, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let err = '';
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  let timer: NodeJS.Timeout | undefined;
  const ready = await Promise.race([
    new Promise<Obj | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parse(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    new Promise<undefined>((resolve) => {
      // deadline: a hub that never says it is ready fails the suite as BLOCKED instead of hanging it
      timer = setTimeout(() => resolve(undefined), 120_000);
    }),
  ]);
  clearTimeout(timer);
  const socket = ready && ready.ready === true && typeof ready.socket === 'string' ? ready.socket : undefined;
  if (!ready || socket === undefined) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch { void 0; }
    throw Error(`BLOCKED: the ${name} hub from ${root} did not start: ${err.slice(-1500)}`);
  }
  const hub: Hub = { name, home, work, env, hook, pid: Number(ready.pid ?? child.pid), child, exit, stderr: () => err, archived: new Set(), heard: [], fault: '' };
  await follow(hub, socket);
  return hub;
}

function follow(hub: Hub, socket: string): Promise<void> {
  const token = readFileSync(join(hub.home, '.deepbuild', 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    hub.feed = sock;
    let buffer = '';
    let step = 0;
    const tell = () => { for (const heard of hub.heard) heard(); };
    sock.setEncoding('utf8');
    sock.on('error', (error) => { hub.fault ||= `the ${hub.name} hub's event stream failed: ${error.message}`; tell(); reject(error); });
    sock.on('close', () => { hub.fault ||= `the ${hub.name} hub's event stream closed`; tell(); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let at: number;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line?.role !== undefined) {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method: 'stream.subscribe', params: { after: 0 } })}\n`);
        } else if (step >= 2 && line?.id === 1) {
          if (line.error !== undefined) {
            hub.fault ||= `the ${hub.name} hub refused or cut its event stream: ${JSON.stringify(line.error)}`;
            tell();
            reject(Error(hub.fault));
          } else if (step === 2 && line.result !== undefined) {
            step = 3;
            resolve();
          } else {
            const event = isObj(line.event) ? line.event : undefined;
            const data = event && isObj(event.data) ? event.data : undefined;
            const ended = data && typeof data.session === 'string' ? data.session : undefined;
            if (event?.kind === 'transcript.archived' && ended !== undefined) {
              hub.archived.add(letters(ended.replace(/^session:/, '')));
              tell();
            }
          }
        }
      }
    });
  });
}

function archivedAll(hub: Hub, ids: string[]): Promise<void> {
  const wanted = ids.map(letters);
  return new Promise((resolve, reject) => {
    let timer: NodeJS.Timeout | undefined;
    const check = () => {
      if (hub.fault) return finish(Error(`BLOCKED: ${hub.fault}`));
      if (wanted.every((id) => hub.archived.has(id))) finish();
    };
    const finish = (error?: Error) => {
      clearTimeout(timer);
      hub.heard = hub.heard.filter((heard) => heard !== check);
      if (error) reject(error); else resolve();
    };
    hub.heard.push(check);
    // deadline: the ended sessions' archive on a hub that never archives them fails the run as BLOCKED instead of hanging it
    timer = setTimeout(() => finish(Error(`BLOCKED: the ${hub.name} hub archived ${wanted.filter((id) => hub.archived.has(id)).length} of the ${wanted.length} ended sessions within 120 s: ${hub.stderr().slice(-1000)}`)), 120_000);
    check();
  });
}

function sessionEnd(hub: Hub, s: Session): Promise<number> {
  const body = JSON.stringify({ session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: 'SessionEnd', permission_mode: 'default', reason: 'other' });
  return new Promise((resolve, reject) => {
    let err = '';
    const t0 = performance.now();
    const child = spawn(hub.hook, ['claude-code', 'SessionEnd'], { cwd: s.cwd, env: hub.env, stdio: ['pipe', 'ignore', 'pipe'] });
    // deadline: a SessionEnd hook that never exits fails the run as BLOCKED instead of hanging it
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.stderr.setEncoding('utf8').on('data', (d: string) => (err += d));
    child.stdin.on('error', () => undefined);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const ms = performance.now() - t0;
      if (code === 0) resolve(ms);
      else reject(Error(`BLOCKED: the ${hub.name} side's deep-hook claude-code SessionEnd exited ${code}${signal ? ` (${signal})` : ''}: ${err.slice(-800)}`));
    });
    child.stdin.end(body);
  });
}

function cpuMs(pid: number): number {
  let ms: number;
  if (process.platform === 'linux') {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    ms = (Number(fields[11]) + Number(fields[12])) * 10;
  } else {
    const out = execFileSync('ps', ['-o', 'time=', '-p', String(pid)], { encoding: 'utf8' }).trim();
    ms = out.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) * 1000;
  }
  if (!Number.isFinite(ms)) throw Error(`BLOCKED: the CPU time of the hub ${pid} can't be read`);
  return ms;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

export interface Load { start: number; end: number }
export interface Measured { hookAdded: number[]; hubAdded: number[]; loads: Load[]; idle: (number | null)[]; lines: string[]; said: string }
interface Readers { load(): number; realLoad(): number; idleMark(): unknown; idleSince(mark: unknown): number | null }

export async function measure(head: Hub, base: Hub, said: string, r: Readers): Promise<Measured> {
  const m: Measured = { hookAdded: [], hubAdded: [], loads: [], idle: [], lines: [], said };
  for (let round = 0; round <= RUNS; round++) {
    const heads = Array.from({ length: SESSIONS }, () => session(head.home, head.work));
    const bases = Array.from({ length: SESSIONS }, () => session(base.home, base.work));
    const cpu0 = [cpuMs(head.pid), cpuMs(base.pid)] as const;
    const start = r.load();
    const realStart = r.realLoad();
    const mark = r.idleMark();
    const differences: number[] = [];
    const headMs: number[] = [];
    const baseMs: number[] = [];
    for (let i = 0; i < SESSIONS; i++) {
      let h: number;
      let b: number;
      if (i % 2 === 0) {
        h = await sessionEnd(head, heads[i]!);
        b = await sessionEnd(base, bases[i]!);
      } else {
        b = await sessionEnd(base, bases[i]!);
        h = await sessionEnd(head, heads[i]!);
      }
      headMs.push(h);
      baseMs.push(b);
      differences.push(h - b);
    }
    await Promise.all([archivedAll(head, heads.map((s) => s.id)), archivedAll(base, bases.map((s) => s.id))]);
    const idle = r.idleSince(mark);
    const end = r.load();
    const realEnd = r.realLoad();
    const cpu1 = [cpuMs(head.pid), cpuMs(base.pid)] as const;
    const hookAdded = Math.max(0, Math.round(median(differences)));
    const hubHead = cpu1[0] - cpu0[0];
    const hubBase = cpu1[1] - cpu0[1];
    const hubAdded = Math.max(0, (hubHead - hubBase) / SESSIONS);
    const line = `${round ? `run ${round}` : 'warm-up'}: ${SESSIONS} SessionEnd hook calls a side, hook path p50 ${median(headMs).toFixed(2)} ms here and ${median(baseMs).toFixed(2)} ms at the merge base, median paired difference ${median(differences).toFixed(3)} ms (${hookAdded} ms in whole ms); hub CPU ${hubHead.toFixed(0)} ms here and ${hubBase.toFixed(0)} ms at the merge base over them, ${hubAdded.toFixed(3)} ms more per ended session; cores idle ${idle === null ? 'unread' : (idle / 1000).toFixed(2)}; one-minute load given to the judge ${start}–${end} (planted), read ${realStart.toFixed(2)}–${realEnd.toFixed(2)}`;
    console.log(line);
    m.lines.push(line);
    if (!round) continue;
    m.hookAdded.push(hookAdded);
    m.hubAdded.push(hubAdded);
    m.loads.push({ start, end });
    m.idle.push(idle);
  }
  return m;
}

async function stopHub(hub: Hub): Promise<void> {
  hub.feed?.destroy();
  for (const pid of new Set([hub.pid, hub.child.pid ?? hub.pid])) {
    try { process.kill(pid, 'SIGTERM'); } catch { void 0; }
  }
  let timer: NodeJS.Timeout | undefined;
  const stopped = await Promise.race([
    hub.exit.then(() => true),
    new Promise<boolean>((resolve) => {
      // deadline: a hub that doesn't stop on SIGTERM is killed by its PID instead of outliving the suite
      timer = setTimeout(() => resolve(false), 15_000);
    }),
  ]);
  clearTimeout(timer);
  if (!stopped) for (const pid of new Set([hub.pid, hub.child.pid ?? hub.pid])) {
    try { process.kill(pid, 'SIGKILL'); } catch { void 0; }
  }
}

export async function stopAll(hubs: Hub[]): Promise<void> {
  for (const hub of hubs) await stopHub(hub);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
