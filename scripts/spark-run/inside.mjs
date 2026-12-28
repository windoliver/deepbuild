import { spawn } from 'node:child_process';
import { renameSync, writeFileSync } from 'node:fs';
import { constants } from 'node:os';

const [mark, bound, ...command] = process.argv.slice(2);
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
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    if (!record.timedOut) record.signalled ??= signal;
    stop();
  });
}
const end = (status) => {
  clearTimeout(timer);
  if (stopping) signalGroup('SIGKILL');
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
