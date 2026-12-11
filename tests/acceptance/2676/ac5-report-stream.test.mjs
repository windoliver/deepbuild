import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { copyHome, descendants, perSecond, plant, readerOrBlocked, removeHome, seedThirtyDayHome, SETTLE_MS, startHub, unbuiltReason } from './idle-hub.mjs';

const MESSAGES_A_SECOND = 2000;
const READ_MS = 20_000;
const LIMIT = 1_000_000;
let seed;
let reader;
let blocked = process.platform === 'darwin' ? unbuiltReason() : 'BLOCKED: the sandbox-report stream is macOS only';

before(async () => {
  if (blocked) return;
  const read = await readerOrBlocked();
  blocked = read.blocked;
  reader = read.reader;
  if (!blocked) seed = await seedThirtyDayHome();
});
after(() => { if (seed) removeHome(seed); });

function writeSystemLog() {
  const logger = spawn('/usr/bin/logger', ['-t', 'deep-2676'], { stdio: ['pipe', 'ignore', 'ignore'] });
  let n = 0;
  const timer = setInterval(() => { // deadline: paces 200 messages each 100 ms for the issue's 2,000 a second, a rate no event sets
    let lines = '';
    for (let i = 0; i < MESSAGES_A_SECOND / 10; i++) lines += `idle hub check message ${++n}\n`;
    logger.stdin.write(lines);
  }, 100);
  return () => { clearInterval(timer); logger.stdin.end(); };
}

async function streamFailures(imports) {
  const home = copyHome(seed);
  const running = await startHub(home, imports);
  const failures = [];
  let streams = [];
  try {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS)); // deadline: the issue's 15 s for the hub to settle, a span no event announces
    streams = descendants(running.hub.pid).filter((p) => /\/usr\/bin\/log stream/.test(p.command));
    if (!streams.length) return [`the hub keeps no sandbox-report stream: no /usr/bin/log stream under ${running.hub.pid}`];
    const stopWriting = writeSystemLog();
    const readings = streams.map((p) => ({ ...p, reading: reader.startReading(p.pid) }));
    await new Promise((resolve) => setTimeout(resolve, READ_MS)); // deadline: the 20 s span the streams are read over while the log is written, which no event announces
    stopWriting();
    for (const p of readings) {
      const own = perSecond(p.reading.stop()).processes.find((q) => q.pid === p.pid);
      if (own?.instructions == null) failures.push(`the stream ${p.pid} (${p.command}): no instruction reading (INCONCLUSIVE)`);
      else if (own.instructions >= LIMIT) failures.push(`the stream ${p.pid} (${p.command}): ${Math.round(own.instructions)} instructions a second at ${MESSAGES_A_SECOND} log messages a second, not under ${LIMIT}`);
    }
  } finally {
    await running.stop();
    await new Promise((resolve) => setTimeout(resolve, 5000)); // deadline: 5 s for the hub's streams to end after it, whose exits no event tells this process since they are not its children
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    for (const p of streams) if (alive(p.pid)) { failures.push(`the stream ${p.pid} (${p.command}) outlived its hub`); process.kill(p.pid, 'SIGTERM'); }
    removeHome(home);
  }
  return failures;
}

test('the sandbox-report stream retires under 1 M instructions a second at 2,000 system log messages a second and ends with its hub', { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  assert.deepEqual(await streamFailures([]), []);
});

test('a planted hub that keeps an unfiltered log stream fails naming that stream', { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  const failures = await streamFailures([plant('unfiltered-log-stream')]);
  assert.match(failures.join('\n'), /^the stream \d+ \(\/usr\/bin\/log stream --style ndjson\): \d+ instructions a second/m);
});
