// One evidence-store workload per run, for the perf lane's budgets (issue #15): node benchmarks/evidence.mjs <task>.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, createReadStream, mkdtempSync, openSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { openEvidenceStore } from '../packages/evidence/dist/index.js';

const DAY = 86_400_000;
const license = { name: 'CC0-1.0', allows: [] };
const root = mkdtempSync(join(tmpdir(), 'deep-evidence-bench-'));
const chunk = (type, data) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), data])));
  return Buffer.concat([head, data, crc]);
};

function writeInputInChildProcess() {
  const held = Array.from({ length: 16 }, () => randomBytes(24).toString('base64url'));
  const file = join(root, 'input.log');
  execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--input', file, ...held], { stdio: 'inherit' });
  return { file, run: { held, env: { CI: 'true', API_TOKEN: held[0], BUILD_ID: held[1] } } };
}
function buildInput(file, held) {
  const out = openSync(file, 'w');
  for (let i = 0, size = 0; size < 8 * 1_048_576;) {
    let block = '';
    for (; block.length < 65_536 && size + block.length < 8 * 1_048_576; i++) block += i % 500 === 0 ? `step ${i}: token ${held[i % 16]}\n` : `step ${i}: compiled module ${randomBytes(6).toString('base64url')} in ${i % 97} ms\n`;
    writeSync(out, block);
    size += block.length;
  }
  closeSync(out);
}

const workloads = {
  // A 1,200 × 1,400 RGB screenshot stored uncompressed: just over 5 MB.
  async 'put-5mb'(store) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(1200, 0);
    ihdr.writeUInt32BE(1400, 4);
    ihdr.set([8, 2, 0, 0, 0], 8);
    const rows = randomBytes((1200 * 3 + 1) * 1400);
    for (let y = 0; y < 1400; y++) rows[y * (1200 * 3 + 1)] = 0;
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows, { level: 0 })), chunk('IEND', Buffer.alloc(0))]);
    const put = await store.connect({ role: 'deepbuild', via: 'journey' }).put({ bytes: png, kind: 'screenshot', source: 'bench', redaction: 'complete', license, declares: 'png' });
    return { bytes: (await store.get(put.evidence.sha256)).size };
  },
  // 8 MB of build output with 16 held values and a run's env, read from a file in 64 KB chunks.
  async 'redact-8mb'(store, input) {
    const sink = store.connect({ role: 'deepbuild', via: 'job' }).text({ kind: 'log', source: 'bench', redaction: 'complete', license, run: input.run });
    for await (const bytes of createReadStream(input.file, { highWaterMark: 65_536 })) await sink.write(bytes);
    const put = await sink.close();
    return { bytes: put.evidence.size, sha256: put.evidence.sha256 };
  },
  async 'redact-8mb-baseline'(_store, input) {
    let bytes = 0;
    for await (const chunk of createReadStream(input.file, { highWaterMark: 65_536 })) bytes += chunk.length;
    return { bytes };
  },
  // A retention pass over 36 days of records at 500 a day, one in ten cited: it removes the 6 oldest days.
  async 'retain-30d'(store, clock) {
    const cited = new Set();
    for (let n = 0; n < 36 * 500; n++) if (n % 10 === 0) cited.add(n.toString(16).padStart(64, '0'));
    clock.now = 36 * DAY;
    return { records: (await store.retain({ cited, archived: new Set() })).removed.length };
  },
};

const task = process.argv[2];
if (task === '--input') { rmSync(root, { recursive: true, force: true }); buildInput(process.argv[3], process.argv.slice(4)); process.exit(0); }
if (!workloads[task]) throw Error(`Unknown task ${task}; one of: ${Object.keys(workloads).join(', ')}`);
try {
  const clock = { now: 0 };
  if (task === 'retain-30d') {
    // The records are written straight into the store's journal, so the run times the pass, not 18,000 puts.
    const records = Array.from({ length: 36 * 500 }, (_, n) => JSON.stringify({
      sha256: n.toString(16).padStart(64, '0'), size: 512, type: 'binary', kind: 'log', source: 'bench', origin: 'deepbuild',
      redaction: 'complete', license, derivedFrom: [], intake: 'captured', storedAt: Math.floor(n / 500) * DAY + (n % 500) * 1000,
    }));
    writeFileSync(join(root, 'records.jsonl'), `${records.join('\n')}\n`);
  }
  const input = task.startsWith('redact-8mb') ? writeInputInChildProcess() : undefined;
  const store = await openEvidenceStore({ root, now: () => clock.now });
  const work = await workloads[task](store, input ?? clock);
  if (work) console.log(JSON.stringify(work.sha256 ? { work: { bytes: work.bytes }, sha256: work.sha256 } : { work }));
} finally {
  rmSync(root, { recursive: true, force: true });
}
