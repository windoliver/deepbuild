import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join, relative, sep } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const SIGNAL = 'SIGVTALRM';
const REPORT = /^report\.\d+\.\d+\.(\d+)\.\d+\.\d+\.json$/;
const HOMES = /(?<![\w.-])(?:\/Users\/(?!Shared\/)|\/home\/)[\w.-]+(?=\/|\b)/g;

export const reportOptions = (folder) => `--report-on-signal --report-signal=${SIGNAL} --report-directory=${JSON.stringify(folder)} --report-exclude-env --report-exclude-network --report-compact`;

export const homeless = (text) => (homedir().length > 1 ? text.replaceAll(homedir(), '~') : text).replace(HOMES, '~');

const cpuMs = (pid, time) => {
  if (platform() === 'linux') try {
    const [user, system] = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1).split(' ').slice(11, 13);
    return (Number(user) + Number(system)) * 10;
  } catch {}
  const [, days = 0, hours = 0, minutes, seconds] = time.match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/) ?? [];
  return minutes === undefined ? null : Math.round((((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000);
};

function listing(tree) {
  if (!tree.length) return new Map();
  const ps = spawnSync('ps', ['-ww', '-o', 'pid=,lstart=,time=,args=', '-p', tree.map(({ pid }) => pid).join(',')], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } });
  const procs = new Map();
  for (const line of ps.stdout?.split('\n') ?? []) {
    const [, pid, start, time, args] = line.match(/^\s*(\d+)\s+(\w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4})\s+(\S+)\s+(.*)$/) ?? [];
    const own = pid && tree.find((holder) => holder.pid === Number(pid) && holder.start === start);
    if (own) procs.set(own.pid, { cpu: cpuMs(own.pid, time), args });
  }
  return procs;
}

function reports(folder) {
  const read = new Map();
  for (const name of readdirSync(folder)) {
    const pid = Number(name.match(REPORT)?.[1]);
    if (!pid) continue;
    try { read.set(pid, JSON.parse(readFileSync(join(folder, name), 'utf8'))); } catch {}
  }
  return read;
}

function handles(report) {
  const live = (report.libuv ?? []).filter((handle) => handle.is_active && handle.is_referenced);
  const others = new Map();
  const said = [];
  for (const handle of live) {
    if (handle.type === 'timer') said.push(`a live timer due in ${handle.firesInMsFromNow} ms`);
    else if (handle.type === 'process') said.push(`a child, PID ${handle.pid}`);
    else others.set(handle.type, (others.get(handle.type) ?? 0) + 1);
  }
  return [...said, ...[...others].map(([type, count]) => `${count} ${type}`)].join(', ') || 'no live handle';
}

const KINDS = [[/RunMicrotasks|PromiseFulfillReactionJob|PromiseReactionJob|AsyncFunctionAwait/, 'promise work'], [/SyncProcessRunner|wait4|waitpid/, 'a wait on a child'], [/kevent|epoll_wait|uv__io_poll|psynch_cvwait|semwait|mach_msg/, 'a wait'], [/./, 'plain code']];
function deepest(text) {
  const lines = text.split('\n');
  const frames = [];
  let depth = -1;
  for (const line of lines.slice(lines.findIndex((entry) => /^Call graph:/.test(entry)) + 2)) {
    const [, indent, , frame] = line.match(/^([ +!:|]*)(\d+) (.+?)(?:  \(in [^)]+\))?(?: \+ [\d,.]+)?(?:  \[.*\])?$/) ?? [];
    if (!frame || indent.length <= depth) break;
    depth = indent.length;
    frames.push(frame.slice(0, 80));
  }
  if (!frames.length) return 'a sample with no main thread';
  const last = frames.slice(-8).join(' ');
  return `its main thread in ${KINDS.find(([pattern]) => pattern.test(last))[1]}: ${frames.slice(-4).reverse().join(' < ')}`;
}

function sampled(pid, folder) {
  const file = join(folder, `sample-${pid}.txt`);
  return new Promise((done) => {
    const sampler = spawn('sample', [String(pid), '1', '-file', file], { stdio: 'ignore' });
    const limit = setTimeout(() => sampler.kill('SIGKILL'), 8_000);
    sampler.on('error', (error) => { clearTimeout(limit); done(error.code === 'ENOENT' ? 'no sampler: sample is not on this host' : `sample failed: ${error.message}`); });
    sampler.on('close', () => {
      clearTimeout(limit);
      try { done(deepest(readFileSync(file, 'utf8'))); } catch { done('sample wrote nothing'); }
    });
  });
}

export async function look(tree, folder, looks) {
  const first = listing(tree);
  const last = looks > 1 ? (await pause(2_000), listing(tree)) : first;
  if (!last.size) return ['  an empty look: no process of the job was left to read'];
  const node = [...last].filter(([, { args }]) => /(?:^|\/)node$/.test(args.split(' ')[0])).map(([pid]) => pid);
  for (const pid of node) try { process.kill(pid, SIGNAL); } catch {}
  const asked = Date.now();
  let read = reports(folder);
  while (Date.now() - asked < 2_000 && node.some((pid) => !read.has(pid))) {
    await pause(100);
    read = reports(folder);
  }
  const after = listing(tree);
  const samples = new Map(await Promise.all([...last.keys()].filter((pid) => !read.has(pid) && after.has(pid)).map(async (pid) => [pid, await sampled(pid, folder)])));
  const lines = [...last].map(([pid, { cpu, args }]) => {
    const ran = looks > 1 ? (first.has(pid) && cpu !== null && first.get(pid).cpu !== null ? `${cpu - first.get(pid).cpu} ms of CPU between the looks` : 'not in the first look') : `${cpu} ms of CPU in all`;
    const what = read.has(pid) ? handles(read.get(pid)) : !after.has(pid) ? (node.includes(pid) ? 'ended on the signal, so it was started without the report flags' : 'gone before it was sampled')
      : `${node.includes(pid) ? 'no report in 2 s; ' : ''}${samples.get(pid)}`;
    return homeless(`  process ${pid}: ${ran}; ${what}; ${args.split(' ').filter((word) => !/^--[\w-]+=/.test(word)).join(' ').slice(0, 300)}`);
  });
  writeFileSync(join(folder, 'look.txt'), `${lines.join('\n')}\n`);
  return lines;
}

export function keep(folder) {
  for (const name of readdirSync(folder)) try { writeFileSync(join(folder, name), homeless(readFileSync(join(folder, name), 'utf8'))); } catch {}
}

export function begun(cwd, report) {
  const open = new Map(), stacks = new Map();
  const path = (file) => relative(cwd, file.startsWith('file:') ? fileURLToPath(file) : file).split(sep).join('/');
  for (const line of report.split('\n')) {
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (typeof row?.file !== 'string' || typeof row.name !== 'string') continue;
    const file = path(row.file), stack = stacks.get(file) ?? [];
    stacks.set(file, stack);
    const at = row.nesting ?? 0;
    if (row.type === 'begin') stack.splice(at, Infinity, row.name);
    const key = JSON.stringify([file, at, row.name]);
    if (row.type === 'begin' && !row.file.endsWith(row.name)) open.set(key, `${file} › ${row.nesting === undefined ? row.name : stack.slice(0, at + 1).join(' › ')}`);
    else if (['pass', 'fail', 'skip'].includes(row.type)) open.delete(key);
  }
  const names = [...open.values()];
  return names.filter((name) => !names.some((other) => other.startsWith(`${name} › `)));
}
