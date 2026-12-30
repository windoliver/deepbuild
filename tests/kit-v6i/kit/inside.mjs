import { spawn } from 'node:child_process';
import { appendFileSync, closeSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { constants } from 'node:os';
import { printedTotals } from './verdict.mjs';

const [mark, bound, exitSeconds, log, times, ...command] = process.argv.slice(2);
const record = { began: Date.now() };
const save = () => {
  writeFileSync(`${mark}.new`, JSON.stringify(record));
  renameSync(`${mark}.new`, mark);
};
save();

const env = { ...process.env };
for (const name of ['MAKEFLAGS', 'CARGO_MAKEFLAGS', 'MFLAGS']) delete env[name];
const child = spawn(command[0], command.slice(1), { stdio: ['ignore', 'inherit', 'inherit'], env, detached: true });
const signalGroup = (signal) => {
  try {
    process.kill(-child.pid, signal);
  } catch {}
};
let stopping = false;
const stop = () => {
  if (stopping || !child.pid) return;
  stopping = true;
  signalGroup('SIGTERM');
  setTimeout(() => signalGroup('SIGKILL'), 10_000);
};
const timer = setTimeout(() => {
  record.timedOut = true;
  stop();
}, Number(bound) * 1000);
let size = -1, printed = 0, since = 0;
const lingers = () => {
  const { size: now } = statSync(log);
  if (now !== size) {
    size = now;
    const total = printedTotals(readFileSync(log, 'utf8'));
    if (total !== printed) [printed, since] = [total, Date.now()];
  }
  return printed > 0 && Date.now() - since >= Number(exitSeconds) * 1000;
};
const watch = Number(exitSeconds) > 0 && setInterval(() => {
  try {
    if (stopping || !lingers()) return;
  } catch {
    return;
  }
  record.lingered = true;
  stop();
}, 5000);
let read = 0;
/** Writes the seconds since the start for each line that came to the log, one line for a line. It only reads the log, and a failure here changes nothing for the step. */
const stamp = () => {
  try {
    const more = Buffer.alloc(statSync(log).size - read), file = openSync(log), got = readSync(file, more, 0, more.length, read);
    closeSync(file);
    read += got;
    appendFileSync(times, `${((Date.now() - record.began) / 1000).toFixed(1)}\n`.repeat(more.subarray(0, got).filter((byte) => byte === 10).length));
  } catch {}
};
const stamps = times && setInterval(stamp, 250);
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    if (!record.timedOut) record.signalled ??= signal;
    stop();
  });
}
const end = (status) => {
  clearTimeout(timer);
  clearInterval(watch);
  clearInterval(stamps);
  if (times) stamp();
  record.ended = Date.now();
  save();
  process.exit(status);
};
child.on('error', (error) => {
  record.spawnError = error.code ?? error.message;
  end(127);
});
child.on('exit', (code, signal) => {
  Object.assign(record, code === null ? { signal } : { code });
  end(signal ? 128 + constants.signals[signal] : code);
});
