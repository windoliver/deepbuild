import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { shipped, transcriptReaders } from '../../../packages/adapters/dist/index.js';
import { openArchive } from '../../../packages/archive/dist/index.js';
import { openAsks } from '../../../packages/asks/dist/index.js';
import { openEvidenceStore } from '../../../packages/evidence/dist/index.js';
import { helperPath } from '../../../packages/evidence/dist/helper.js';
import { openRecord } from '../../../packages/record/dist/index.js';

const [home, nowText, transcript, session] = process.argv.slice(2);
const now = Number(nowText);
if (!home || !transcript || !session || !Number.isSafeInteger(now)) throw Error(`usage: node pass.mjs <home> <now> <transcript> <session letters>, got ${process.argv.slice(2).join(' ')}`);
const root = join(home, '.deepbuild');
const evidenceRoot = join(root, 'evidence');
const handle = `session:${session}`;

const bytesUnder = (dir) => {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += bytesUnder(path);
    else if (entry.isFile()) total += statSync(path).size;
  }
  return total;
};

const store = await openEvidenceStore({ root: evidenceRoot, now: () => now });
const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now, evidence: store, readers: transcriptReaders });
const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
const archive = await openArchive({ record, evidence: store, asks, adapters: shipped(), env: { HOME: home }, connection: { writer: 'ext:deepbuild/archive', actor: 'you', scope: 'you' }, now: () => now, held: () => [] });

const copies = async () => {
  const out = [];
  for (let after = 0; ;) {
    const page = await record.read({ after, limit: 1000, kinds: ['transcript.archived'] });
    if (!page.length) return out;
    out.push(...page.filter((e) => e.data?.session === handle));
    after = page[page.length - 1].log_pos;
  }
};

const before = await copies();
const evidenceBefore = bytesUnder(evidenceRoot);
globalThis.gc?.();
const rssStart = process.memoryUsage.rss();
const maxBefore = process.resourceUsage().maxRSS * 1024;
let peak = rssStart;
let maxGapMs = 0;
let error;
const started = performance.now();
let last = started;
// deadline: the 5 ms timer the criterion names; each tick records how long the loop left it unserved
const timer = setInterval(() => {
  const at = performance.now();
  maxGapMs = Math.max(maxGapMs, at - last);
  last = at;
  peak = Math.max(peak, process.memoryUsage.rss());
}, 5);
try {
  await archive.pass();
} catch (e) {
  error = e instanceof Error ? e.message : String(e);
}
const ended = performance.now();
clearInterval(timer);
maxGapMs = Math.max(maxGapMs, ended - last);
peak = Math.max(peak, process.memoryUsage.rss());
const maxAfter = process.resourceUsage().maxRSS * 1024;
const rise = Math.max(peak - rssStart, maxAfter - maxBefore);
const added = bytesUnder(evidenceRoot) - evidenceBefore;

const after = await copies();
const newest = after.at(-1);
let matches = null;
if (newest) {
  const copy = createHash('sha256');
  for await (const chunk of store.chunks(String(newest.data.evidence))) copy.update(chunk);
  const file = createHash('sha256');
  for await (const chunk of createReadStream(transcript)) file.update(chunk);
  matches = copy.digest('hex') === file.digest('hex');
}
console.log(JSON.stringify({
  at: 'result', ms: ended - started, maxGapMs, rise, peak: Math.max(peak, maxAfter), rssStart, added,
  size: statSync(transcript).size, newCopies: after.length - before.length, archivedSize: Number(newest?.data?.source?.size ?? -1),
  matches, helper: helperPath(), ...(error === undefined ? {} : { error }),
}));
await record.close();
process.exit(0);
