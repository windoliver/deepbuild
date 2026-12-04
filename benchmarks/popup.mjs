import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TASK = 'popup-fold-and-dieline';
const BIN = 'deep-show';
const RUNS = 5;
const SIZE = [300, 200];
const SESSION = 'sess-bench';
const [TEN, BOOK] = ['01JB829B000000000000000001', '01JB829B000000000000000002'];

function png(wide, high) {
  const rows = Buffer.alloc((wide * 3 + 1) * high, 180);
  for (let y = 0; y < high; y++) rows[y * (wide * 3 + 1)] = 0;
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(wide, 0);
  header.writeUInt32BE(high, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function tent(id, pages, reach, top, tall, caliper) {
  const [left, peak, right] = [SIZE[0] / 2 - reach, SIZE[0] / 2, SIZE[0] / 2 + reach];
  const [tabTop, tabEnd] = [top + 1, top + tall - 1];
  const strip = (from, to) => [[from, tabTop], [to, tabTop], [to, tabEnd], [from, tabEnd]];
  const lines = [[[left, tabTop], [left, tabEnd]], [[right, tabTop], [right, tabEnd]]];
  return {
    id, caliper, lines, pages,
    outline: [[left - 8, tabTop], [left, tabTop], [left, top], [right, top], [right, tabTop], [right + 8, tabTop], [right + 8, tabEnd], [right, tabEnd], [right, top + tall], [left, top + tall], [left, tabEnd], [left - 8, tabEnd]],
    folds: [{ line: lines[0], kind: 'valley' }, { line: [[peak, top], [peak, top + tall]], kind: 'mountain' }, { line: lines[1], kind: 'valley' }],
    tabs: [{ path: strip(left - 8, left), to: pages[0] }, { path: strip(right, right + 8), to: pages[1] }],
  };
}

function row(id, count, caliper) {
  const pitch = SIZE[1] / (count + 1);
  const pages = [`${id}-left`, `${id}-right`];
  return { id, pages, cards: Array.from({ length: count }, (_, k) => tent(`${id}-c${k + 1}`, pages, 20 + 5 * (k % 5), pitch * (k + 0.5), pitch * 0.7, caliper)) };
}

function document(title, spreads, evidence) {
  const items = {};
  const channels = {};
  const constraints = {};
  let order = 0;
  const put = (id, item) => { items[id] = { id, name: id, order: `a${String(order++).padStart(4, '0')}`, ...item }; };
  for (const s of spreads) {
    put(s.id, { kind: 'spread@1', params: { pages: s.pages, size: SIZE, angle: 0 } });
    channels[`${s.id}-opens`] = { target: `items/${s.id}/params/angle`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '180s', value: 180, interp: 'linear' } } };
    for (const card of s.cards) {
      const xs = card.outline.map((p) => p[0]);
      const ys = card.outline.map((p) => p[1]);
      const art = png(Math.ceil(((Math.max(...xs) - Math.min(...xs)) / 25.4) * 300), Math.ceil(((Math.max(...ys) - Math.min(...ys)) / 25.4) * 300));
      const front = createHash('sha256').update(art).digest('hex');
      mkdirSync(join(evidence, front.slice(0, 2)), { recursive: true });
      writeFileSync(join(evidence, front.slice(0, 2), front.slice(2)), art);
      put(card.id, { kind: 'card@1', params: { outline: card.outline, folds: card.folds, tabs: card.tabs, art: { front }, ...(card.caliper ? { paper: { caliper: card.caliper } } : {}) } });
      constraints[`${card.id}-glue`] = { kind: 'glued', card: card.id, tabs: card.tabs.map((t, k) => ({ to: t.to, line: card.lines[k] })) };
    }
  }
  return { format: 1, profile: 'scene', title, description: `${title}, the #829 budgets fixture.`, size: [640, 480], requires: { modules: { popup: '^1' } }, transport: { span: '200s' }, items, channels, constraints };
}

function once() {
  const loadStart = loadavg()[0], mark = idleMark();
  const folder = mkdtempSync(join(tmpdir(), 'deep-popup-bench-'));
  try {
    const evidence = join(folder, 'evidence');
    const ten = document('A spread with ten cards', [row('ten', 10, 0.15)], evidence);
    const forty = document('A six-spread book with 40 cards', [7, 7, 7, 7, 6, 6].map((count, k) => row(`b${k + 1}`, count)), evidence);
    const sweeps = { ten: 19 };
    const floating = Object.keys(ten.items);
    const check = { kind: 'geometry.audit', scope: 'scene', tolerance: { sunk: 0.0001, touch: 0.0001, land: 0.0001 }, sweeps, support: { floating } };
    const scenario = {
      evidence, sessions: { [SESSION]: { thread: 'thread-bench', name: 'bench', process: { pid: 4100, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }], panels: { main: { rect: [0, 0, 1280, 720] } },
      docs: { [TEN]: { panel: 'main' }, [BOOK]: { panel: 'main' } },
      claims: { 'claim:01JB829B000000000000000003': { session: SESSION, deliverables: [TEN], requirements: [{ id: 'req:01JB829B000000000000000004', check }] } },
      calls: [
        { call: 'deep_show', session: SESSION, doc: TEN, document: ten, include: ['issues'] }, { call: 'verdict', claim: 'claim:01JB829B000000000000000003' },
        { call: 'deep_show', session: SESSION, doc: BOOK, document: forty, include: ['issues'] }, { call: 'export', doc: BOOK, out: join(folder, 'book.pdf'), video: { codec: 'dieline' }, dieline: {} },
      ],
    };
    const out = spawnSync(join(root, 'target', 'release', BIN), ['run'], { cwd: root, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    const answer = out.status === 0 ? JSON.parse(out.stdout.trim().split('\n')[0]) : null;
    const row829 = answer?.replies?.[1]?.requirements?.[0];
    const receipt = answer?.replies?.[3]?.receipt;
    if (answer?.ok !== true || row829?.result !== 'PASS' || answer.replies[3].outcome !== 'exported') throw Error(`${BIN} run exited ${out.status}: ${(out.stdout || out.stderr).slice(0, 1500)}`);
    return { fold_check_ms: row829.timing.check_ms, export_s: receipt.timing.wall, loadStart, loadEnd: loadavg()[0], idle: idleSince(mark) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function measure() {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '--bin', BIN, '--no-default-features', '--features', 'full'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (built.status !== 0) throw Error(`cargo build --release --bin ${BIN} exited ${built.status}`);
  const toolchain = spawnSync('rustc', ['-V'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  once();
  const runs = Array.from({ length: RUNS }, once);
  console.log(JSON.stringify({ task: TASK, fingerprint: { ...fingerprint(), build: { profile: 'release', toolchain } }, runs }));
}

function judge(current) {
  const profile = current?.fingerprint?.build?.profile ?? null;
  if (profile !== 'release') return { task: TASK, status: 'INVALID', profile, targets: {}, reason: 'only a release build is timed' };
  const { targets } = JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))).tasks.find((t) => t.id === TASK);
  const runs = current.runs ?? [];
  const loads = runs.map((r) => ({ start: r.loadStart, end: r.loadEnd })), idle = runs.map((r) => r.idle);
  const judged = Object.fromEntries(Object.entries(targets).map(([name, limit]) => [name, judgeLimit({ limit, runs: runs.map((r) => r[name]), fingerprint: current.fingerprint, loads, idle })]));
  const statuses = Object.values(judged).map((v) => v.status);
  const status = ['FAIL', 'BLOCKED', 'INCONCLUSIVE'].find((s) => statuses.includes(s)) ?? 'PASS';
  const reasons = Object.entries(judged).filter(([, v]) => v.reason).map(([name, v]) => `${name}: ${v.reason}`);
  return { task: TASK, status, profile, targets: judged, ...(reasons.length ? { reason: reasons.join(' | ') } : {}) };
}

if (process.argv[2] === 'judge') {
  try { console.log(JSON.stringify(judge(JSON.parse(readFileSync(0, 'utf8'))?.current))); }
  catch (error) { console.log(JSON.stringify({ task: TASK, status: 'BLOCKED', targets: {}, reason: `invalid judge input: ${error.message}` })); }
} else {
  measure();
}
