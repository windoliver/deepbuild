import { readFileSync, writeSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { EXTRA_LINE_DOC, FLOOD_BYTES, FLOOD_LINE, SECRET_LINE, unknownId } from './planted-words.mjs';

const print = (answer) => writeSync(1, `${JSON.stringify(answer)}\n`);
const die = () => process.kill(process.pid, 'SIGABRT');

function sayAll(text) {
  const bytes = Buffer.from(text);
  for (let at = 0; at < bytes.length;) at += writeSync(2, bytes, at);
}

function serveCanvas() {
  let stalled = false;
  createInterface({ input: process.stdin }).on('line', (text) => {
    if (stalled) return;
    const { world, call, ...members } = JSON.parse(text);
    if (world) return print({ ...members, ok: true });
    if (!call) return print({ ...members, ok: false, code: 'bad_input' });
    const items = call.document?.items ?? {};
    if (items.stall) { stalled = true; return undefined; }
    if (items.flood) sayAll(FLOOD_LINE.repeat(FLOOD_BYTES / FLOOD_LINE.length));
    if (items.flood || items.secret) sayAll(SECRET_LINE);
    if (items.boom || items.flood || items.secret) return die();
    if (call.doc?.startsWith(EXTRA_LINE_DOC)) print({ id: unknownId(process.pid), ok: true, reply: { made_for: 'no call', core: process.pid, revisions: [] }, presented: null, held: 0 });
    return print({ ...members, ok: true, reply: { outcome: 'presented', made_for: call.document?.title ?? call.doc, core: process.pid, revisions: [], issues: [], snapshots: [] }, presented: null, held: 0 });
  }).on('close', () => process.exit(0));
}

function serveDecode() {
  createInterface({ input: process.stdin }).once('line', (text) => {
    if (readFileSync(JSON.parse(text).path, 'utf8').startsWith('boom')) return die();
    return print({ reply: { frames: 0 } });
  });
}

if (process.argv[2] === 'decode-worker') serveDecode();
else serveCanvas();
