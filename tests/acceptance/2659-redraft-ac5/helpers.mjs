import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const ID = '#2659.c7555f79';
export const PLANTED = 'shared_evaluation_marks_every_item_changed';
export const ANIMATED = 100;
export const STILL = 100;
export const EDITED = 'm050';
export const AT = '1s';

const THROTTLE = join(REPO, 'scripts', 'throttle.mjs');
const WAIT_MINUTES = '60';
const DOC = '01JB2659DA0000000000000005';
const SESSION = 'sess-2659-ac5';
const DOCUMENT_READS = ['refs', 'children', 'siblings', 'asset'];

const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);
const named = (prefix, k) => `${prefix}${String(k).padStart(3, '0')}`;
export const animatedIds = () => Array.from({ length: ANIMATED }, (_, k) => named('m', k));
export const stillIds = () => Array.from({ length: STILL }, (_, k) => named('s', k));

export function builtDeepShow() {
  const run = spawnSync(process.execPath, [THROTTLE, 'build', '--wait', WAIT_MINUTES, '--', 'cargo', 'build', '--locked', '--bin', 'deep-show'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 6 * 3_600_000, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no build grant within ${WAIT_MINUTES} minutes: ${tail(run.stdout)}`);
  if (run.error || run.status !== 0) assert.fail(`BLOCKED: cargo build --locked --bin deep-show exited ${run.status}: ${run.error?.message ?? tail(run.stderr)}`);
  return join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-show');
}

export function board(editedFill) {
  const items = { ground: { kind: 'rect@1', order: 'a0', params: { box: [0, 0, 640, 480], paint: { fill: { role: 'ground' } } } } };
  const channels = {};
  animatedIds().forEach((id, k) => {
    items[id] = { kind: 'rect@1', order: `b${String(k).padStart(3, '0')}`, params: { box: [0, 0, 4, 4], paint: { fill: { role: id === EDITED ? editedFill : 'ink' } } }, at: { pos: [0, 4 * k, 0] } };
    channels[`x_${id}`] = { target: `items/${id}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '2s', value: 300, interp: 'linear' } } };
  });
  stillIds().forEach((id, k) => {
    items[id] = { kind: 'rect@1', order: `c${String(k).padStart(3, '0')}`, params: { box: [0, 0, 4, 4], paint: { fill: { role: 'muted' } } }, at: { pos: [400, 4 * k, 0] } };
  });
  for (const [id, item] of Object.entries(items)) Object.assign(item, { id, name: `Rect ${id}` });
  return {
    format: 1, profile: 'board', seed: 2659, title: 'One item edited', size: [640, 480], items, channels,
    description: `${ANIMATED} rects a channel each moves across 2 s and ${STILL} still rects; between two frames at ${AT} one moving rect's fill changes.`,
  };
}

export function editedBetweenTwoFrames(bin, startArgs = []) {
  const show = (document) => ({ call: 'deep_show', session: SESSION, doc: DOC, document, t: AT, include: ['issues'] });
  const frame = { call: 'eval', doc: DOC, t: AT };
  const calls = [{ call: 'schedule' }, show(board('ink')), frame, show(board('accent')), frame];
  const scenario = {
    evidence: mkdtempSync(join(tmpdir(), 'deep-2659-ac5-')),
    sessions: { [SESSION]: { thread: 'thread-2659-ac5', name: 'An agent: edits one rect of a moving board', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { p1: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'p1' } },
    calls,
  };
  const shown = ['deep-show', 'run', ...startArgs].join(' ');
  const run = spawnSync(bin, ['run', ...startArgs], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  if (run.error?.code !== 'EPIPE') assert.equal(run.error, undefined, `${shown} ran: ${run.error?.message}`);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  assert.equal(run.status, 0, `${shown} exits 0, taking its start arguments; stdout: ${out.join('\n').slice(0, 800)}; stderr: ${tail(run.stderr)}`);
  assert.equal(out.length, 1, `${shown} answers one line`);
  const answer = JSON.parse(out[0]);
  assert.equal(answer.ok, true, `${shown} takes the scenario: ${out[0].slice(0, 1500)}`);
  assert.equal(answer.replies.length, calls.length, `${shown}: one reply per call`);
  const [schedule, first, before, second, after] = answer.replies;
  for (const [reply, what] of [[first, 'the board'], [second, `the board with ${EDITED}'s fill changed`]]) {
    assert.equal(reply.outcome, 'presented', `${what} is presented: ${JSON.stringify(reply).slice(0, 1500)}`);
  }
  for (const [reply, what] of [[before, 'the first frame'], [after, 'the second frame']]) {
    assert.equal(reply.outcome, 'evaluated', `${what} at ${AT} is evaluated: ${JSON.stringify(reply).slice(0, 1500)}`);
    assert.ok(Array.isArray(reply.nodes) && reply.nodes.length > 0, `${what} reports its nodes`);
  }
  assert.equal(after.t, before.t, 'both frames are at the same time');
  return { schedule, before, after };
}

const operatorsOf = (schedule) => new Map(Object.values(schedule.phases ?? {}).flat().map((o) => [o.operator, o]));

function arraysWritten(schedule) {
  const folded = new Map();
  for (const [into, names] of Object.entries(schedule.contributions ?? {})) {
    for (const name of names) folded.set(name, into);
  }
  return (o) => o.writes.flatMap((w) => (folded.has(w) ? [w, folded.get(w)] : [w]));
}

export function readersOfTheEdit(schedule, nodes) {
  const ops = operatorsOf(schedule);
  const writes = arraysWritten(schedule);
  const op = (n) => {
    const o = ops.get(n.operator);
    assert.ok(o, `the schedule declares the operator ${n.operator}`);
    return o;
  };
  const readsTheDocument = (n) => {
    const o = op(n);
    return o.reads.some((r) => DOCUMENT_READS.includes(r) || r.startsWith('set(')) || (o.per === 'document' && o.reads.includes('self'));
  };
  const reached = new Set(nodes.filter((n) => n.item === EDITED || readsTheDocument(n)));
  for (let grown = true; grown;) {
    grown = false;
    const written = [...reached].flatMap((w) => writes(op(w)).map((a) => [a, w.item]));
    for (const n of nodes) {
      if (reached.has(n)) continue;
      const reads = op(n).reads;
      if (written.some(([a, item]) => reads.includes(a) && (item === null || n.item === null || item === n.item))) {
        reached.add(n);
        grown = true;
      }
    }
  }
  return reached;
}

export const nodeName = (n) => `${n.operator} ${n.item ?? '(document)'}`;

export function ranBeyondTheEdit({ schedule, after }) {
  const reached = readersOfTheEdit(schedule, after.nodes);
  return after.nodes.filter((n) => n.run === 'ran' && !reached.has(n)).map(nodeName);
}
