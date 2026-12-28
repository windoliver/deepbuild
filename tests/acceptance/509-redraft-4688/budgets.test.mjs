import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { FILM_SECONDS, REPO, busFilm, deepShow, exportFilm, readStored, sha256 } from './film.mjs';
import { LINES, narratedFilm, transcribe, unheard, useHost } from './host.mjs';

const ID = '#509.39975b5a';
const os = createRequire(import.meta.url)('node:os');
const CORES = os.cpus().length;
const PLANTED = CORES + 3.5;
os.loadavg = () => [PLANTED, PLANTED, PLANTED];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit } = await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);

const LIMIT_MS = 60_000;
const BYTES_PER_SECOND = 800;
const SUBBLOCKS_PER_SECOND = 100;
const STEREO = 2;

function bakesHold(dir) {
  const evidence = join(dir, 'evidence');
  mkdirSync(evidence, { recursive: true });
  const bin = deepShow(dir);
  const { status, answer, stderr } = exportFilm(bin, evidence, busFilm(evidence), join(dir, 'film.mp4'));
  const shownAnswer = JSON.stringify(answer).slice(0, 2000);
  assert.equal(status, 0, `deep-show run exits 0; stderr: ${stderr.slice(-1500)}`);
  assert.equal(answer?.ok, true, `deep-show run answers the scenario ok: ${shownAnswer}`);
  const [presented, exported] = Array.isArray(answer.replies) ? answer.replies : [];
  assert.equal(presented?.outcome, 'presented', `the two-bus film is presented: ${shownAnswer}`);
  assert.equal(exported?.outcome, 'exported', `the two-bus film exports: ${shownAnswer}`);
  const bakes = exported.receipt?.bakes;
  assert.ok(Array.isArray(bakes) && bakes.length > 0, `the export's receipt lists its power bakes as bakes: ${JSON.stringify(exported.receipt ?? null).slice(0, 2000)}`);
  const shownBakes = JSON.stringify(bakes);
  for (const bus of ['voice', 'music']) assert.ok(bakes.some((bake) => bake?.bus === bus), `the receipt lists a power bake of the bus ${bus}: ${shownBakes}`);
  const readings = [];
  for (const bake of bakes) {
    const what = `the power bake of ${JSON.stringify(bake?.bus)}`;
    assert.equal(bake.channels, STEREO, `${what} has the stereo mix's two channels: ${shownBakes}`);
    const stored = readStored(evidence, String(bake.sha256));
    assert.ok(stored, `${what}: the evidence store holds ${bake.sha256}`);
    assert.equal(sha256(stored), bake.sha256, `${what}: the stored file hashes to its name`);
    assert.equal(stored.length, bake.bytes, `${what}: the receipt's bytes are the stored file's ${stored.length}`);
    assert.equal(bake.subblocks, SUBBLOCKS_PER_SECOND * FILM_SECONDS, `${what}: one sub-block per 10 ms of the ${FILM_SECONDS} s film`);
    const perChannel = stored.length / bake.channels / FILM_SECONDS;
    readings.push(`${bake.bus} ${stored.length} B, ${perChannel} B/s per channel`);
    assert.equal(perChannel, BYTES_PER_SECOND, `${what}: ${stored.length} bytes over ${bake.channels} channels and ${FILM_SECONDS} s is ${perChannel} B/s per channel, not ${BYTES_PER_SECOND}`);
  }
  console.log(`${ID} power bakes of a ${FILM_SECONDS} s two-bus film: ${readings.join('; ')}`);
}

// deadline: the whole file, a deep-show build and export, the speech host's start and six passes of 24 transcriptions, inside the lane's 20-minute cap
test(`${ID} budgets: a 60 s narrated film's lines and mix windows transcribe in under 60 s on the reference Mac's CPU, judged by the cores left idle and never by the load, and each bus's power bake adds 800 B/s per channel`, { timeout: 1_150_000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-509-redraft-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  bakesHold(dir);

  const host = await useHost();
  t.after(host.stop);
  const { calls, speech, gap } = await narratedFilm();
  assert.equal(calls.length, 2 * LINES.length, `each of the ${LINES.length} lines is transcribed alone and in its mix window`);
  const pass = async () => {
    const records = [];
    for (const call of calls) records.push(await transcribe(call));
    return records;
  };
  const heardAll = (records, which) => {
    const wrong = calls.map((call, k) => unheard(call, records[k])).filter(Boolean);
    assert.deepEqual(wrong, [], `${which}: every transcript is narration.transcript's record of the PCM sent, and hears its line`);
  };
  heardAll(await pass(), 'the warm-up pass');

  const runs = [];
  const loads = [];
  const idle = [];
  for (let k = 0; k < 5; k++) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const began = performance.now();
    const records = await pass();
    runs.push(performance.now() - began);
    idle.push(idleSince(mark));
    loads.push({ start, end: os.loadavg()[0] });
    heardAll(records, `timed run ${k + 1}`);
  }

  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const unloaded = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
  const shown = `${calls.length} transcriptions (${speech.toFixed(1)} s of speech, ${gap.toFixed(2)} s between lines) took ${runs.map((ms) => ms.toFixed(0)).join(', ')} ms against ${LIMIT_MS} ms; cores idle ${JSON.stringify(idle)} thousandths; planted one-minute load ${PLANTED} on ${CORES} cores; ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  assert.deepEqual(verdict, unloaded, `the one-minute load decided the verdict: beside the planted load ${PLANTED} it reads ${JSON.stringify(verdict)}, beside a load of 0 ${JSON.stringify(unloaded)}`);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${shown}`);
  assert.notEqual(verdict.status, 'FAIL', `FAIL ${shown}`);
  if (verdict.status === 'INCONCLUSIVE') {
    const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: [2000, 2000, 2000, 2000, 2000] }).status === 'PASS';
    const spare = idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
    assert.ok(!(fit && spare), `on a fit reference Mac, with a core or more idle over every run, the judge read INCONCLUSIVE: ${shown}`);
    t.skip(`INCONCLUSIVE ${shown}`);
    return;
  }
  assert.equal(verdict.status, 'PASS', shown);
});
