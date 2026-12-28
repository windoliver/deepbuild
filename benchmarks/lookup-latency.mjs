import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { transcriptReaders } from '@deepbuild/adapters';
import { openEvidenceStore } from '@deepbuild/evidence';
import { lookup } from '@deepbuild/reading/lookup';
import { openRecord, openRecordReader, ulid } from '@deepbuild/record';

const root = mkdtempSync(join(tmpdir(), 'lookup-latency-'));
const path = join(root, 'ledger.db');
const now = () => 1_760_013_451_000;
const sessionId = (n) => 'session' + String(n).padStart(4, '0');
const frequent = Array.from({ length: 50 }, (_, i) => `session:${sessionId(999 - Math.floor(i / 40))}#m${i % 40}`);
const queries = new Map([['retry', frequent], ['backoff', ['session:session0007#m0']], ['absent', []]]);

async function seed(record, evidence) {
  const capture = evidence.connect({ role: 'deepbuild', via: 'capture' });
  for (let i = 0; i < 1000; i++) {
    const session = sessionId(i);
    const lines = Array.from({ length: 40 }, (_, n) => {
      const content = `retry ${session} ${n} ${i === 7 && n === 0 ? 'backoff' : 'connection'}`;
      return JSON.stringify({ type: 'user', uuid: `m${n}`, message: { role: 'user', content } });
    });
    const put = await capture.put({ bytes: Buffer.from(lines.join('\n') + '\n'), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
    assert.equal(put.status, 'stored');
    const ts = now() + i;
    await record.append({ writer: 'core', actor: 'you', scope: 'you', session }, {
      v: 1, id: ulid(ts), kind: 'transcript.archived', ts, data: { session: `session:${session}`, evidence: put.evidence.sha256 },
    });
  }
  await record.indexTranscripts();
  await record.sync();
}

async function measure(source, record) {
  for (const [query, expected] of queries) {
    const times = [];
    const hashes = new Set();
    for (let round = 0; round < 12; round++) {
      const start = performance.now();
      const result = await lookup(record, query);
      times.push(performance.now() - start);
      assert.deepEqual(result.hits.map((h) => h.handle), expected);
      hashes.add(createHash('sha256').update(JSON.stringify(result)).digest('hex'));
    }
    assert.equal(hashes.size, 1);
    const [first, ...warm] = times;
    warm.sort((a, b) => a - b);
    console.log(JSON.stringify({ source, query, first, median: warm[5], max: warm.at(-1), digest: [...hashes][0], load: loadavg()[0] }));
  }
}

try {
  const evidence = await openEvidenceStore({ root: join(root, 'evidence'), now });
  const options = { path, evidence, readers: transcriptReaders };
  const record = await openRecord({ ...options, now });
  try {
    await seed(record, evidence);
    await measure('store', record);
    const reader = openRecordReader(options);
    try { await measure('reader', reader); } finally { reader.close(); }
  } finally { await record.close(); }
} finally { rmSync(root, { recursive: true, force: true }); }
