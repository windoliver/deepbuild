import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';

const SETTLE_MS = 5_000;
const IDLE_WINDOW_MS = 20_000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function residentBytes(pid) {
  const ps = spawnSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' });
  const kib = Number(ps.stdout.trim());
  if (ps.status !== 0 || !Number.isSafeInteger(kib) || kib <= 0) throw Error(`pid ${pid} is not running, so it has no idle RSS`);
  return kib * 1024;
}

async function launched({ argv, cwd }, during) {
  const child = spawn(argv[0], argv.slice(1), { cwd, stdio: 'ignore' });
  const exited = new Promise((done) => child.on('exit', done));
  const failed = new Promise((_, fail) => child.on('error', fail));
  try {
    return await Promise.race([during(child), failed]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
}

async function idleReading(subject) {
  return launched(subject, async (child) => {
    await sleep(SETTLE_MS);
    const mark = idleMark();
    await sleep(IDLE_WINDOW_MS);
    if (child.exitCode !== null || child.signalCode !== null) throw Error(`${subject.argv.join(' ')} exited during the idle window`);
    return { rssBytes: residentBytes(child.pid), idle: idleSince(mark) };
  });
}

async function warmedUp(subject) {
  await launched(subject, () => sleep(SETTLE_MS));
}

const { subjects, runs } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const readings = Object.fromEntries(subjects.map(({ name }) => [name, { rssBytes: [], idle: [] }]));
for (const subject of subjects) await warmedUp(subject);
for (let run = 0; run < runs; run += 1) {
  for (const subject of subjects) {
    const { rssBytes, idle } = await idleReading(subject);
    readings[subject.name].rssBytes.push(rssBytes);
    readings[subject.name].idle.push(idle);
  }
}
console.log(JSON.stringify({ fingerprint: fingerprint(), readings }));
