import { writeSync } from 'node:fs';
import net from 'node:net';
import { createInterface } from 'node:readline';

const report = net.connect(process.env.AC3927_REPORT);
report.on('error', () => process.exit(3));
report.on('close', () => process.exit(0));
const tell = (event) => report.write(`${JSON.stringify({ core: process.pid, ...event })}\n`);
const print = (answer) => writeSync(1, `${JSON.stringify(answer)}\n`);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function serve(plan, orders) {
  let calls = 0;
  let silent = false;
  let held = null;
  const out = (answer) => (held ? held.push(answer) : print(answer));
  orders.on('line', (text) => {
    if (!JSON.parse(text).release || !held) return;
    const queued = held;
    held = null;
    tell({ event: 'released', answers: queued.length });
    for (const answer of queued) print(answer);
  });
  const answerLine = (text) => {
    let line = null;
    try { line = JSON.parse(text); } catch {}
    if (!isObject(line)) { if (!silent) out({ ok: false, code: 'bad_input' }); return; }
    const { world, call, ...members } = line;
    if (isObject(world)) { if (!silent) out({ ...members, ok: true }); return; }
    if (!isObject(call)) { if (!silent) out({ ...members, ok: false, code: 'bad_input' }); return; }
    calls += 1;
    const title = isObject(call.document) && typeof call.document.title === 'string' ? call.document.title : (call.doc ?? null);
    tell({ event: 'read', call: calls, title, session: call.session ?? null });
    if (plan.fault === 'silent' && calls === plan.at) { silent = true; tell({ event: 'silent', call: calls, title }); }
    if (silent) return;
    if (plan.fault === 'hold' && title === plan.title && !held) { held = []; tell({ event: 'holding', call: calls, title }); }
    out({ ...members, ok: true, reply: { outcome: 'presented', made_for: title, core: process.pid, revisions: [], issues: [], snapshots: [] }, presented: null, held: 0 });
  };
  createInterface({ input: process.stdin }).on('line', answerLine).on('close', () => process.exit(0));
}

const lines = createInterface({ input: report });
lines.once('line', (plan) => serve(JSON.parse(plan), lines));
tell({ event: 'started' });
