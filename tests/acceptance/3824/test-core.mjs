import { writeSync } from 'node:fs';
import net from 'node:net';
import { createInterface } from 'node:readline';

const report = net.connect(process.env.AC3824_REPORT);
report.on('error', () => process.exit(3));
report.on('close', () => process.exit(0));
const tell = (event, then) => report.write(`${JSON.stringify({ core: process.pid, ...event })}\n`, then);
const print = (answer) => writeSync(1, `${JSON.stringify(answer)}\n`);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function serve(plan) {
  let calls = 0;
  let membersOfCallBefore = {};
  let lastReply = null;
  let leaving = false;
  const faultIs = (fault, at) => plan.fault === fault && calls === at;
  const answerLine = (text) => {
    if (leaving) return;
    let line = null;
    try { line = JSON.parse(text); } catch {}
    if (!isObject(line)) { print({ ok: false, code: 'bad_input' }); return; }
    const { world, call, ...members } = line;
    if (isObject(world)) { print({ ...members, ok: true }); return; }
    if (!isObject(call)) { print({ ...members, ok: false, code: 'bad_input' }); return; }
    calls += 1;
    const doc = call.doc ?? null;
    tell({ event: 'read', call: calls, doc, members });
    if (faultIs('leaves', plan.at)) {
      leaving = true;
      tell({ event: 'leaving', call: calls, doc }, () => process.exit(0));
      return;
    }
    if (faultIs('extra', plan.at + 1)) {
      tell({ event: 'extra', before: calls, doc, repeats: lastReply.reply.made_for });
      print(lastReply);
    }
    const reply = { ok: true, reply: { revisions: [], made_for: doc, core: process.pid }, presented: null, held: 0 };
    const answer = faultIs('another', plan.at) ? { ...membersOfCallBefore, ...reply } : { ...members, ...reply };
    if (faultIs('another', plan.at)) tell({ event: 'another', call: calls, doc, carried: membersOfCallBefore, due: members });
    membersOfCallBefore = members;
    if (faultIs('swallow', plan.at)) { tell({ event: 'swallowed', call: calls, doc }); return; }
    lastReply = answer;
    print(answer);
  };
  createInterface({ input: process.stdin }).on('line', answerLine).on('close', () => process.exit(0));
}

createInterface({ input: report }).once('line', (plan) => serve(JSON.parse(plan)));
tell({ event: 'started' });
