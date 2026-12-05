import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SIZE = [1936, 1584];
export const LIMIT_MS = 5;
export const CALLS = 20;
export const RUNS = 5;
export const AS_BOXES = 'visible_table_as_boxes';
const WHAT = 'tests/acceptance/3017-redraft-4688 timing reading of render-back';

export const tilde = (text) => String(text).split(homedir()).join('~');

export function buildShow() {
  const args = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  const built = spawnSync('cargo', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // deadline: a release build of deep-show, warm or cold, bounded so the folder ends inside its 18 minutes
    timeout: 840_000,
  });
  if (built.error) return { error: `cargo ${args.join(' ')} could not finish: ${built.error.message}` };
  if (built.status !== 0) return { error: `cargo ${args.join(' ')} exited ${built.status}:\n${tilde(built.stderr.split('\n').filter((l) => !/Compiling|Blocking waiting|Finished|Download/.test(l)).join('\n').slice(-4000))}` };
  const dir = mkdtempSync(join(tmpdir(), 'deep-3017r-bin-'));
  const bin = join(dir, 'deep-show');
  copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'release', 'deep-show'), bin);
  return { bin, dir };
}

const FLICKS = 705_600_000;
const MS = FLICKS / 1000;
const PERIOD = FLICKS / 120;
const CLOCK = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
const slot = (n) => (120 + 10 * n) * PERIOD;
const SESSION = { id: 'sess-alpha', thread: 'thread-alpha', layer: 'alpha-main', name: 'Test agent alpha', process: { pid: 4100, start: 1_000 } };
const DOC = '01JB3017R00000000000000001';

const unlit = (color) => ({ kind: 'material@1', params: { base_color: [...color, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } });
const box = (pos, size, material) => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });

export const WALL = 'wall';
export function sceneDocument() {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 40], target: [0, 0, 0], fov: 60, near: 0.1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    'mat-a': unlit([0.8, 0.3, 0.2]),
    'mat-b': unlit([0.2, 0.7, 0.3]),
    'mat-c': unlit([0.2, 0.3, 0.8]),
    'mat-wall': unlit([0.6, 0.6, 0.6]),
    [WALL]: box([-13, 0, 10], [12, 30, 0.2], 'mat-wall'),
  };
  for (let k = 0; k < 1000; k++) {
    const [c, r] = [k % 40, Math.floor(k / 40)];
    items[`b${String(k).padStart(4, '0')}`] = box([-19.5 + c, -12 + r, 0], [0.6, 0.6, 0.6], ['mat-a', 'mat-b', 'mat-c'][k % 3]);
  }
  const full = {};
  let n = 0;
  for (const [id, item] of Object.entries(items)) full[id] = { id, name: id, order: `a${String(n++).padStart(4, '0')}`, layer: SESSION.layer, ...item };
  return {
    format: 1, profile: 'scene', title: 'Visible table timing', description: 'A grid of 1,000 boxes, a quarter behind a wall.', size: SIZE, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } },
    layers: { [SESSION.layer]: { writer: `agent:${SESSION.thread}`, title: SESSION.name, order: 'a0' } },
    items: full,
  };
}

export function scenario(evidence, planted) {
  return {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: SESSION.process.pid, ppid: 1, start: SESSION.process.start }],
    clock: CLOCK,
    panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } },
    docs: { [DOC]: { panel: 'main', document: sceneDocument() } },
    calls: Array.from({ length: CALLS }, (_, n) => ({ call: 'render_back', at: slot(n), session: SESSION.id, doc: DOC, t: 0, rev: 0, size: SIZE })),
    ...(planted ? { planted } : {}),
  };
}

export class Undrawable extends Error {}

export function renderBacks(bin, home, planted) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3017r-evidence-'));
  try {
    const input = `${JSON.stringify(scenario(evidence, planted))}\n`;
    const started = performance.now();
    const run = spawnSync(bin, ['run'], {
      cwd: REPO,
      input,
      encoding: 'utf8',
      env: { ...process.env, HOME: home },
      maxBuffer: 256 * 1024 * 1024,
      killSignal: 'SIGKILL',
      // deadline: 20 render-backs at 1936 x 1584 take seconds; a hung deep-show is stopped here
      timeout: 300_000,
    });
    const ms = performance.now() - started;
    const label = `deep-show run, ${CALLS} render-backs at ${SIZE.join(' x ')}${planted ? `, planted ${planted}` : ''}`;
    if (run.error) throw Error(`${label}: ${run.error.message}`);
    if (run.status !== 0) throw Error(`${label} exited ${run.status}: ${tilde((run.stderr ?? '').slice(-2000))}`);
    const lines = run.stdout.split('\n').filter((l) => l !== '');
    const answer = JSON.parse(lines[0] ?? 'null');
    if (lines.length !== 1 || answer?.ok !== true || !Array.isArray(answer.replies) || answer.replies.length !== CALLS)
      throw Error(`${label}: not one answer with ${CALLS} replies: ${run.stdout.slice(0, 800)}`);
    const undrawn = answer.replies.find((r) => /unsupported_platform|gpu_unavailable|no_device/.test(JSON.stringify(r)));
    if (undrawn) throw new Undrawable(`this machine could not draw a 3D render-back: ${JSON.stringify(undrawn).slice(0, 300)}`);
    return { ms, replies: answer.replies };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};
const readOr = (path) => {
  try {
    return readFileSync(path, 'utf8').trim();
  } catch {
    return null;
  }
};

function fileLease(home) {
  const dir = join(home, '.cache', 'deepbuild-gpu');
  const path = join(dir, 'lease');
  const mine = String(process.pid);
  mkdirSync(dir, { recursive: true });
  for (let tries = 0; tries < 2; tries++) {
    try {
      writeFileSync(path, mine, { flag: 'wx' });
      return {
        held: true,
        from: `the file ${tilde(path)}`,
        ours: async () => readOr(path) === mine,
        release: async () => {
          if (readOr(path) === mine) rmSync(path, { force: true });
        },
      };
    } catch (error) {
      if (error.code !== 'EEXIST') return { held: false, why: `the machine's GPU lease ${tilde(path)} can't be taken: ${error.message}` };
      const holder = Number(readOr(path));
      if (Number.isSafeInteger(holder) && holder > 0 && alive(holder)) return { held: false, why: `another GPU job, process ${holder}, holds the machine's GPU lease ${tilde(path)}` };
      rmSync(path, { force: true });
    }
  }
  return { held: false, why: `the machine's GPU lease ${tilde(path)} was taken again as soon as a dead holder's file was removed` };
}

function findHub(home) {
  const root = join(home, '.deepbuild');
  let config = {};
  try {
    config = JSON.parse(readFileSync(join(root, 'config.json'), 'utf8'));
  } catch {
    config = {};
  }
  const hub = config?.hub ?? {};
  let cwd = process.cwd();
  try {
    cwd = realpathSync(cwd);
  } catch {
    cwd = process.cwd();
  }
  const used = Object.entries(hub.use && typeof hub.use === 'object' ? hub.use : {})
    .filter(([worktree, address]) => typeof address === 'string' && address.startsWith('unix:') && (cwd.startsWith(worktree) || process.cwd().startsWith(worktree)))
    .sort((a, b) => b[0].length - a[0].length)[0];
  const socket = used ? used[1].slice('unix:'.length)
    : typeof hub.address === 'string' && hub.address.startsWith('unix:') ? hub.address.slice('unix:'.length) : join(root, 'hub.sock');
  const beside = join(dirname(socket), 'control.token');
  const token = readOr(existsSync(beside) ? beside : join(root, 'control.token'));
  return token ? { socket, token } : null;
}

let start = null;
const started = () => {
  if (start === null) {
    try {
      start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
    } catch {
      start = '';
    }
  }
  return start;
};

function hubCall(hub, method, params) {
  return new Promise((resolve) => {
    const socket = connect(hub.socket);
    let stage = 0;
    let buffer = '';
    const done = (value) => {
      socket.destroy();
      resolve(value);
    };
    // deadline: a hub that stops answering a lease call leaves the file as the lease, as deep-show's own wait does
    socket.setTimeout(60_000, () => done(null));
    socket.on('error', () => done(null));
    socket.on('close', () => done(null));
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return done(null);
        }
        if (stage === 0) {
          if (message?.hello !== 'deep-hub') return done(null);
          socket.write(`${JSON.stringify({ v: 1, hello: 'cli', token: hub.token, peer: { pid: process.pid, start: started() } })}\n`);
          stage = 1;
        } else if (stage === 1) {
          if (message && typeof message === 'object' && 'role' in message) {
            socket.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
            stage = 2;
          }
        } else if (message?.id === 1) {
          return done(message.result ?? null);
        }
      }
      return undefined;
    });
  });
}

export async function takeLease(home) {
  const hub = findHub(home);
  if (hub) {
    const reply = await hubCall(hub, 'lease.gpu', { mode: 'exclusive', what: WHAT, cwd: process.cwd() });
    if (reply?.status === 'granted' && reply.above) {
      if (reply.lease?.mode === 'exclusive') return { held: true, from: `the hub's table, under ${JSON.stringify(reply.above.command)}`, ours: async () => true, release: async () => {} };
      return { held: false, why: `the reading runs under ${JSON.stringify(reply.above.command)}, whose GPU lease is ${reply.lease?.mode}, so another GPU job may share the GPU` };
    }
    if (reply?.status === 'granted') {
      const place = { ticket: reply.ticket, secret: reply.secret };
      return {
        held: true,
        from: `the hub's table, lease ${reply.lease?.id}`,
        ours: async () => (await hubCall(hub, 'lease.gpu', place))?.status === 'granted',
        release: async () => {
          await hubCall(hub, 'lease.release', place);
        },
      };
    }
    if (reply?.status === 'waiting') {
      await hubCall(hub, 'lease.release', { ticket: reply.ticket, secret: reply.secret });
      return { held: false, why: `another GPU job holds the machine's GPU lease in the hub's table: ${reply.line ?? 'the hub put this reading in line'}` };
    }
  }
  return fileLease(home);
}

function tableOf(replies, planted, what) {
  for (const [k, reply] of replies.entries()) {
    const label = `${what}, render-back ${k + 1}`;
    if (reply.outcome !== 'presented') throw Error(`${label} was not presented: ${JSON.stringify(reply).slice(0, 600)}`);
    const snapshot = reply.snapshots?.[0];
    if (snapshot?.w !== SIZE[0] || snapshot?.h !== SIZE[1]) throw Error(`${label}'s snapshot is ${snapshot?.w} x ${snapshot?.h}, not ${SIZE.join(' x ')}`);
    if (!Array.isArray(reply.visible) || reply.visible.length === 0) throw Error(`${label} has no visible table: ${JSON.stringify(reply).slice(0, 600)}`);
  }
  const [first] = replies;
  return { rows: first.visible.length, withPx: first.visible.filter((row) => Number.isFinite(row?.px) && row.px > 0).length, hidden: Array.isArray(first.hidden) ? first.hidden.length : null, cut: first.cut ?? null, planted: planted ?? null };
}

export async function reading({ home, bin, childHome, bench, loadavg }) {
  let renders = 0;
  const lease = await takeLease(home);
  if (!lease.held) return { status: 'INCONCLUSIVE', reason: lease.why, renders };
  try {
    const runs = [];
    const loads = [];
    const idle = [];
    const spans = [];
    let tables = null;
    for (let k = 0; k <= RUNS; k++) {
      const order = k % 2 ? [AS_BOXES, null] : [null, AS_BOXES];
      const ms = new Map();
      const loadStart = loadavg()[0];
      const mark = bench.idleMark();
      for (const planted of order) {
        let drawn;
        try {
          drawn = renderBacks(bin, childHome, planted);
        } catch (error) {
          if (error instanceof Undrawable) return { status: 'INCONCLUSIVE', reason: error.message, renders };
          throw error;
        }
        renders += 1;
        ms.set(planted, drawn);
      }
      const cores = bench.idleSince(mark);
      const loadEnd = loadavg()[0];
      if (!(await lease.ours())) return { status: 'INCONCLUSIVE', reason: `the machine's GPU lease (${lease.from}) was taken by another GPU job during ${k ? `run ${k}` : 'the warm-up'}`, renders };
      const table = tableOf(ms.get(null).replies, null, 'the render-backs with the table');
      const boxes = tableOf(ms.get(AS_BOXES).replies, AS_BOXES, `the render-backs planted ${AS_BOXES}`);
      if (table.withPx !== table.rows || table.hidden === null) throw Error(`the render-backs with the table don't read it from the object-ID pass: ${table.rows} rows, ${table.withPx} with px, hidden ${table.hidden}`);
      if (boxes.withPx !== 0) throw Error(`the render-backs planted ${AS_BOXES} still carry px in ${boxes.withPx} rows, so they are no render-back without the table`);
      tables = { table, boxes };
      if (k === 0) continue;
      runs.push(Math.max(0, (ms.get(null).ms - ms.get(AS_BOXES).ms) / CALLS));
      loads.push({ start: loadStart, end: loadEnd });
      idle.push(cores);
      spans.push({ tableMs: ms.get(null).ms, boxesMs: ms.get(AS_BOXES).ms });
    }
    return { status: 'READ', runs, loads, idle, spans, tables, lease: lease.from, renders };
  } finally {
    await lease.release();
  }
}
