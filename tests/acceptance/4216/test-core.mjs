import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const report = net.connect(process.env.AC4216_REPORT);
report.on('error', () => process.exit(3));
report.on('close', () => process.exit(0));
const tell = (event) => report.write(`${JSON.stringify({ core: process.pid, ...event })}\n`);
const print = (answer) => process.stdout.write(`${JSON.stringify(answer)}\n`);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const SHOWS = new Set(['deep_show', 'deep show']);

let world = { docs: {}, sessions: {}, evidence: '' };
let armed = null;
let held = null;
let calls = 0;
const revs = new Map();
const writersOf = new Map();

const out = (answer) => (held ? held.push(answer) : print(answer));
const panelOf = (doc) => (isObject(world.docs?.[doc]) && typeof world.docs[doc].panel === 'string' ? world.docs[doc].panel : 'main');
const labelOf = (call) => (SHOWS.has(call.call) && isObject(call.document) && typeof call.document.title === 'string' ? call.document.title : `${call.call} ${call.doc ?? ''}`.trim());

function writerOf(call) {
  if (typeof call.session === 'string') {
    const session = isObject(world.sessions?.[call.session]) ? world.sessions[call.session] : {};
    const thread = typeof session.thread === 'string' ? session.thread : call.session;
    return { kind: 'agent', id: thread, name: typeof session.name === 'string' ? session.name : thread };
  }
  return { kind: 'you', id: 'you', name: 'You' };
}

function present(call, label) {
  const doc = String(call.doc);
  const rev = (revs.get(doc) ?? 0) + 1;
  revs.set(doc, rev);
  const writer = writerOf(call);
  const own = `${writer.kind}-${createHash('sha256').update(`${writer.kind}:${writer.id}`).digest('hex').slice(0, 12)}`;
  const writers = writersOf.get(doc) ?? new Map();
  writers.set(own, writer);
  writersOf.set(doc, writers);
  const bytes = JSON.stringify({ doc, rev, writer: `${writer.kind}:${writer.id}`, document: call.document });
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (typeof world.evidence === 'string' && world.evidence) {
    mkdirSync(join(world.evidence, hash.slice(0, 2)), { recursive: true });
    writeFileSync(join(world.evidence, hash.slice(0, 2), hash.slice(2)), bytes);
  }
  const panel = panelOf(doc);
  const layers = [];
  for (const placed of Object.keys(isObject(world.docs) ? world.docs : {})) {
    if (panelOf(placed) !== panel) continue;
    for (const [layer, by] of writersOf.get(placed) ?? []) {
      layers.push({ layer, owner: { kind: by.kind, id: by.id }, band: by.kind === 'you' ? 'you' : 'agent', outline: by.kind === 'agent', name: by.name, doc: placed, items: [], picture: null });
    }
  }
  const presented = { doc, rev, hash, patch: null, writer: { kind: writer.kind, id: writer.id }, layer: own, rect: [0, 0, 800, 600], layers, session: call.session ?? null };
  return { reply: { outcome: 'presented', made_for: label, doc, rev, core: process.pid, issues: [], snapshots: [] }, presented };
}

function answerCall(call, label) {
  if (SHOWS.has(call.call) && typeof call.doc === 'string' && isObject(call.document)) return present(call, label);
  if (call.call === 'revisions') {
    const last = revs.get(String(call.doc)) ?? 0;
    return { reply: { made_for: label, doc: call.doc, revisions: Array.from({ length: last }, (_, i) => ({ rev: i + 1, state: i + 1 === last ? 'current' : 'past' })) }, presented: null };
  }
  if (call.call === 'render_back') return { reply: { outcome: 'presented', made_for: label, doc: call.doc, rev: call.rev ?? null, core: process.pid, issues: [], snapshots: [] }, presented: null };
  return { reply: { made_for: label, core: process.pid }, presented: null };
}

function answerLine(text) {
  let line = null;
  try { line = JSON.parse(text); } catch {}
  if (!isObject(line)) return out({ ok: false, code: 'bad_input' });
  const { world: given, call, ...members } = line;
  if (isObject(given)) {
    world = given;
    tell({ event: 'world', docs: Object.keys(isObject(given.docs) ? given.docs : {}), sessions: Object.keys(isObject(given.sessions) ? given.sessions : {}) });
    return out({ ...members, ok: true });
  }
  if (!isObject(call)) return out({ ...members, ok: false, code: 'bad_input' });
  calls += 1;
  const label = labelOf(call);
  const lane = typeof call.session === 'string' ? call.session : isObject(call.peer) ? 'you' : '';
  tell({ event: 'read', n: calls, label, call: call.call, doc: call.doc ?? null, session: call.session ?? null, lane });
  if (!held && armed !== null && (armed === '*' || armed === label)) {
    armed = null;
    held = [];
    tell({ event: 'holding', n: calls, label });
  }
  const { reply, presented } = answerCall(call, label);
  return out({ ...members, ok: true, reply, presented, held: 0 });
}

createInterface({ input: report }).on('line', (text) => {
  const order = JSON.parse(text);
  if (typeof order.hold === 'string') {
    armed = order.hold;
    tell({ event: 'armed', hold: order.hold });
  }
  if (order.release === true && held) {
    const queued = held;
    held = null;
    tell({ event: 'released', answers: queued.length });
    for (const answer of queued) print(answer);
  }
});
createInterface({ input: process.stdin }).on('line', answerLine).on('close', () => process.exit(0));
tell({ event: 'started' });
