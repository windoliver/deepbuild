import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { openEvidenceStore } from '@deepbuild/evidence';
import { BYTES, chunked, fieldText, MB, mulberry32, word } from './field-text.mjs';

const CORES = os.cpus().length;
const PLANTED_LOAD = CORES + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit } = await import('../../../scripts/benchmark.mjs');

const ID = '#761.51e647b5';
const LIMIT = 10;
const MACHINE_PROBLEM = /none of |power \(mains\) is|Low Power Mode is|thermal state is|macOS build is missing/;
const anyUse = { name: 'CC0-1.0', allows: ['export', 'report', 'post'] };
const roots = [];
after(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }); });

async function storeText(writer, request, chunks) {
  const sink = writer.text(request);
  for (const chunk of chunks) await sink.write(chunk);
  return sink.close();
}

function checkFields(stored, input) {
  const lines = new TextDecoder().decode(stored).split('\n');
  assert.equal(lines.length, input.lineCount + 1, `${ID}: the stored text has ${lines.length - 1} lines, not the ${input.lineCount} printed`);
  for (const { at, name, value } of input.fields) {
    const line = lines[at];
    assert.ok(!line.includes(value), `${ID}: line ${at + 1} kept the value under ${name.trim()}: ${line}`);
    assert.ok(line.startsWith(name), `${ID}: line ${at + 1} lost its field name ${name.trim()}: ${line}`);
  }
}

test(`${ID} with the field rules, redaction adds under 10 ms per MB of text on the reference Mac`, { timeout: 900_000 }, async (t) => { // deadline: six 16 MB text puts and six plain puts with their generation, well under 15 minutes on any reference Mac
  const root = mkdtempSync(join(os.tmpdir(), 'deep-761-redraft-'));
  roots.push(root);
  const store = await openEvidenceStore({ root, now: () => 1_767_225_600_000 });
  const writer = store.connect({ role: 'deepbuild', via: 'job' });
  const rng = mulberry32(0x761);
  const held = Array.from({ length: 16 }, () => word(rng, 32));
  const run = { held, env: { CI: 'true', NODE_ENV: 'test', PORT: '3000', API_TOKEN: word(rng, 24), BUILD_ID: word(rng, 24) } };
  const runs = [];
  const loads = [];
  const idle = [];
  for (let k = 0; k < 6; k++) {
    const input = fieldText(k, 0x7610 + k);
    assert.ok(input.bytes.length >= BYTES, `${ID}: run ${k} printed ${input.bytes.length} bytes, under ${MB} MB`);
    const chunks = chunked(input.bytes);
    const plain = new Uint8Array(input.bytes);
    plain[0] = 0x23;
    const loadStart = os.loadavg()[0];
    const mark = idleMark();
    const t0 = performance.now();
    const scrubbedPut = await storeText(writer, { kind: 'log', source: 'run:budget-761', redaction: 'complete', license: anyUse, run }, chunks);
    const scrubbed = performance.now() - t0;
    const t1 = performance.now();
    const plainPut = await writer.put({ bytes: plain, kind: 'log', source: 'run:budget-761', redaction: 'complete', license: anyUse });
    const unscrubbed = performance.now() - t1;
    const cores = idleSince(mark);
    const loadEnd = os.loadavg()[0];
    assert.equal(scrubbedPut.status, 'stored', `${ID}: the text put was refused: ${scrubbedPut.reason}`);
    assert.equal(plainPut.status, 'stored', `${ID}: the plain put was refused: ${plainPut.reason}`);
    if (k === 0) checkFields(await store.read(scrubbedPut.evidence.sha256), input);
    if (k === 0) continue;
    runs.push(Math.max(0, (scrubbed - unscrubbed) / (input.bytes.length / 1_048_576)));
    loads.push({ start: loadStart, end: loadEnd });
    idle.push(cores);
  }
  assert.ok(loads.every(({ start, end }) => start > CORES && end > CORES), `${ID}: the planted load did not reach the judge's readings: ${JSON.stringify(loads)}`);
  const verdict = judgeLimit({ limit: LIMIT, runs, fingerprint: fingerprint(), loads, idle });
  const shown = `redaction with the field rules (ms per MB, limit ${LIMIT}): runs ${runs.map((r) => r.toFixed(2)).join(', ')}; idle ${JSON.stringify(idle)}; load ${PLANTED_LOAD} planted on ${CORES} cores`;
  t.diagnostic(`${verdict.status} ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  if (verdict.status === 'PASS') return;
  assert.notEqual(verdict.status, 'FAIL', `${ID}: FAIL ${shown}: ${verdict.reason}`);
  assert.equal(verdict.status, 'INCONCLUSIVE', `${ID}: ${verdict.status} ${shown}: ${verdict.reason}`);
  const unfit = MACHINE_PROBLEM.test(verdict.reason ?? '');
  const idleShort = idle.some((cores) => !Number.isFinite(cores) || cores < 1000);
  assert.ok(unfit || idleShort, `${ID}: INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle, so the judge read the load: ${shown}: ${verdict.reason}`);
  t.skip(`INCONCLUSIVE ${shown}: ${verdict.reason}`);
});
