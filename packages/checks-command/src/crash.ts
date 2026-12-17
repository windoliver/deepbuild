import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';

export type CrashPlant = 'nearest-exported-symbol' | 'crash-report-by-name' | 'crash-key-by-address' | 'crash-key-by-signal';
export interface CrashFrame { image: string; offset: number; symbol: string; file: string | null; line: number | null }
export interface Crash { signal: string; report: string | null; frames: CrashFrame[]; key: string | null; top: string | null }
export interface MemoryEnd { peak_mb: number; reason: string }
export interface Busy { thread: string; frames: string[]; top: string | null }
interface Image { name?: string; base?: number; uuid?: string }
interface Frame { imageIndex?: number; imageOffset?: number; symbol?: string; sourceFile?: string; sourceLine?: number }
interface Body { pid?: number; procName?: string; procLaunch?: string; exception?: { signal?: string }; faultingThread?: number; threads?: { frames?: Frame[] }[]; usedImages?: Image[] }
interface Jetsam { memoryStatus?: { pageSize?: number }; processes?: { pid?: number; reason?: string; rpages?: number; lifetimeMax?: number }[] }
interface Owned extends CrashFrame { own: boolean; address: number }

export const REPORT_WAIT_MS = 10_000;
export const UNSYMBOLIZED = 'unsymbolized';
export const REPORTED = new Set(['SIGQUIT', 'SIGILL', 'SIGTRAP', 'SIGABRT', 'SIGEMT', 'SIGFPE', 'SIGBUS', 'SIGSEGV', 'SIGSYS']);
export const OVER_LIMIT = 'per-process-limit';
export const SYSTEM_MEMORY = 'system memory';
export const SIGKILLED_STATUS = 137;
const POLL_MS = 200;
const WRITTEN_BEFORE_MS = 2_000;
const KEY_FRAMES = 5;
const SKIPPED = new Set(['node_modules', '.git']);
const MAX_ENTRIES = 50_000;
const LC_UUID = 0x1b;
const MACH_HEADER = '__mh_execute_header';
const MIB = 1024 * 1024;
const PAGE = 16_384;

export const reportsWatched = (): boolean => process.platform === 'darwin' || process.env.DEEP_TEST_DIAGNOSTIC_REPORTS !== undefined;
const reportFolders = (): string[] => {
  const seam = process.env.DEEP_TEST_DIAGNOSTIC_REPORTS;
  return seam !== undefined ? [seam] : [join(userInfo().homedir, 'Library/Logs/DiagnosticReports'), '/Library/Logs/DiagnosticReports'];
};

function parts(text: string): { header: string; body: unknown } | null {
  const cut = text.indexOf('\n');
  try { return cut < 0 ? null : { header: text.slice(0, cut), body: JSON.parse(text.slice(cut + 1)) as unknown }; } catch { return null; }
}

async function firstReport<T>(since: number, wait: number, read: (text: string) => T | null): Promise<T | null> {
  const until = Date.now() + wait;
  for (;;) {
    for (const dir of reportFolders()) {
      let names: string[];
      try { names = readdirSync(dir).filter((n) => n.endsWith('.ips')).sort(); } catch { continue; }
      for (const name of names) {
        const path = join(dir, name);
        try {
          if (statSync(path).mtimeMs < since - WRITTEN_BEFORE_MS) continue;
          const found = read(readFileSync(path, 'utf8'));
          if (found !== null) return found;
        } catch { continue; }
      }
    }
    if (Date.now() >= until) return null;
    await new Promise((done) => setTimeout(done, Math.min(POLL_MS, Math.max(0, until - Date.now()))));
  }
}

const launchSecond = (launch: string | undefined): number | null => {
  const m = launch === undefined ? null : /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)(?:\.\d+)? ([+-])(\d\d)(\d\d)$/.exec(launch);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, sign, oh, om] = m;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)) / 1000 - (sign === '-' ? -1 : 1) * (Number(oh) * 3600 + Number(om) * 60);
};
function startedNear(launch: string | undefined, start: string): boolean {
  const launched = launchSecond(launch);
  const started = Date.parse(start);
  return launched === null || Number.isNaN(started) || Math.abs(launched - Math.floor(started / 1000)) <= 1;
}

function uuidsOf(path: string): string[] {
  let fd: number | undefined;
  try {
    fd = openSync(path, 'r');
    const at = (offset: number, length: number): Buffer => { const b = Buffer.alloc(length); readSync(fd!, b, 0, length, offset); return b; };
    const one = (offset: number): string[] => {
      const h = at(offset, 32);
      if (h.readUInt32LE(0) !== 0xfeedfacf) return [];
      const count = h.readUInt32LE(16);
      const commands = at(offset + 32, h.readUInt32LE(20));
      for (let i = 0, p = 0; i < count && p + 8 <= commands.length; i++) {
        const size = commands.readUInt32LE(p + 4);
        if (commands.readUInt32LE(p) === LC_UUID) return [commands.subarray(p + 8, p + 24).toString('hex')];
        if (size < 8) break;
        p += size;
      }
      return [];
    };
    const head = at(0, 8);
    if (head.readUInt32BE(0) !== 0xcafebabe) return one(0);
    const table = at(8, head.readUInt32BE(4) * 20);
    return Array.from({ length: head.readUInt32BE(4) }, (_, i) => one(table.readUInt32BE(i * 20 + 8))).flat();
  } catch { return []; } finally { if (fd !== undefined) closeSync(fd); }
}

function ownImages(checkout: string): { binaries: Set<string>; dsyms: Map<string, string> } {
  const binaries = new Set<string>();
  const dsyms = new Map<string, string>();
  let entries = 0;
  const walk = (dir: string, inDsym: boolean): void => {
    let list;
    try { list = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (++entries > MAX_ENTRIES) return;
      const path = join(dir, e.name);
      if (e.isDirectory()) { if (!SKIPPED.has(e.name)) walk(path, inDsym || e.name.endsWith('.dSYM')); continue; }
      const dwarf = inDsym && dir.endsWith('/Contents/Resources/DWARF');
      if (!e.isFile() || (!dwarf && (statSync(path).mode & 0o111) === 0)) continue;
      for (const uuid of uuidsOf(path)) if (dwarf) dsyms.set(uuid, path); else binaries.add(uuid);
    }
  };
  walk(checkout, false);
  return { binaries, dsyms };
}

const atos = (dsym: string, base: number, addresses: number[]): Promise<string[]> => new Promise((done) => {
  const args = ['-o', dsym, '-l', `0x${base.toString(16)}`, ...addresses.map((a) => `0x${a.toString(16)}`)];
  execFile('/usr/bin/atos', args, { timeout: 5_000, env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' } }, (error, stdout) => done(error ? [] : stdout.split('\n')));
});

async function framesOf(body: Body, checkout: string, plant: string | undefined): Promise<Owned[]> {
  const own = ownImages(checkout);
  const images = body.usedImages ?? [];
  const uuid = (i: number): string => (images[i]?.uuid ?? '').replaceAll('-', '').toLowerCase();
  const raw = (body.threads?.[body.faultingThread ?? 0]?.frames ?? []).filter((f) => typeof f.imageIndex === 'number' && typeof f.imageOffset === 'number');
  const frames = raw.map((f): Owned => {
    const mine = own.binaries.has(uuid(f.imageIndex!)) || own.dsyms.has(uuid(f.imageIndex!));
    const symbol = mine ? (plant === 'nearest-exported-symbol' ? MACH_HEADER : UNSYMBOLIZED) : f.symbol ?? UNSYMBOLIZED;
    const source = !mine && f.sourceFile !== undefined && f.sourceLine !== undefined;
    return { image: images[f.imageIndex!]?.name ?? '???', offset: f.imageOffset!, symbol, file: source ? f.sourceFile! : null, line: source ? f.sourceLine! : null, own: mine, address: (images[f.imageIndex!]?.base ?? 0) + f.imageOffset! };
  });
  for (const index of new Set(raw.map((f) => f.imageIndex!))) {
    const dsym = own.dsyms.get(uuid(index));
    if (dsym === undefined) continue;
    const at = frames.flatMap((_, i) => (raw[i]!.imageIndex === index ? [i] : []));
    const lines = await atos(dsym, images[index]?.base ?? 0, at.map((i) => frames[i]!.address));
    at.forEach((i, n) => {
      const m = /^(\S.*?) \(in [^)]*\)(?: \((.+):(\d+)\))?$/.exec(lines[n]?.trim() ?? '');
      if (!m || m[1]!.startsWith('0x')) return;
      Object.assign(frames[i]!, { symbol: m[1]!, file: m[2] ?? null, line: m[3] === undefined ? null : Number(m[3]) });
    });
  }
  return frames;
}

const frameName = (f: CrashFrame): string => (f.symbol === UNSYMBOLIZED ? `${f.image} +0x${f.offset.toString(16)} (unsymbolized)` : `${f.symbol} (in ${f.image})${f.file === null ? '' : ` ${f.file}:${f.line}`}`);
const keyPart = (f: Owned, plant: string | undefined): string =>
  plant === 'crash-key-by-address' ? `0x${f.address.toString(16)}` : f.symbol === UNSYMBOLIZED ? `${f.image}+0x${f.offset.toString(16)}` : `${f.image} ${f.symbol}`;

export interface CrashOf { pid: number; start: string; since: number; signal: string; checkout: string; program: string; scrub: (text: string) => string; plant?: string | undefined }
export async function crashOf(o: CrashOf): Promise<Crash> {
  const found = await firstReport(o.since, REPORT_WAIT_MS, (text) => {
    const body = parts(text)?.body as Body | undefined;
    const ours = o.plant === 'crash-report-by-name' ? body?.procName === o.program : body?.pid === o.pid && startedNear(body.procLaunch, o.start);
    return body && ours ? { text, body } : null;
  });
  if (!found) return { signal: o.signal, report: null, frames: [], key: null, top: null };
  const frames = await framesOf(found.body, o.checkout, o.plant);
  const signal = found.body.exception?.signal ?? o.signal;
  const own = frames.filter((f) => f.own);
  const keyed = o.plant === 'crash-key-by-signal' ? [] : own.slice(0, KEY_FRAMES).map((f) => keyPart(f, o.plant));
  return {
    signal, report: o.scrub(found.text), frames: frames.map(({ image, offset, symbol, file, line }) => ({ image, offset, symbol, file, line })),
    key: createHash('sha256').update([signal, ...keyed].join('\n')).digest('hex'), top: own[0] ? frameName(own[0]) : null,
  };
}

const CGROUPS = '/sys/fs/cgroup';
export interface GroupCount { group: string; kills: number; limits: number }
const textOf = (file: string): string | null => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
const countOf = (events: string | null, name: string): number | null => {
  const found = events === null ? null : new RegExp(`^${name} (\\d+)$`, 'm').exec(events);
  return found ? Number(found[1]) : null;
};

export function groupCountOf(pid: number): GroupCount | null {
  const line = textOf(`/proc/${pid}/cgroup`)?.split('\n').find((l) => l.startsWith('0::'));
  if (line === undefined) return null;
  const group = join(CGROUPS, line.slice(3));
  const events = textOf(join(group, 'memory.events'));
  const kills = countOf(events, 'oom_kill');
  return kills === null ? null : { group, kills, limits: countOf(events, 'oom') ?? 0 };
}

const mbOf = (file: string): number | null => {
  const bytes = Number(textOf(file) ?? NaN);
  return Number.isFinite(bytes) ? Math.round(bytes / MIB) : null;
};
export const groupPeakOf = (g: GroupCount): number | null => mbOf(join(g.group, 'memory.peak'));

export function memoryEndInGroup(before: GroupCount, peakMb: number | null): MemoryEnd | null {
  const events = textOf(join(before.group, 'memory.events'));
  if ((countOf(events, 'oom_kill') ?? 0) <= before.kills) return null;
  const max = mbOf(join(before.group, 'memory.max'));
  const own = (countOf(events, 'oom') ?? 0) > before.limits && max !== null;
  return { peak_mb: peakMb ?? 0, reason: own ? `its control group's memory.max of ${max} MiB` : SYSTEM_MEMORY };
}

export async function memoryEndOf(pid: number, since: number): Promise<MemoryEnd | null> {
  return firstReport(since, REPORT_WAIT_MS, (text) => {
    const report = parts(text);
    if (!report || !/"bug_type"\s*:\s*"298"/.test(report.header)) return null;
    const body = report.body as Jetsam;
    const killed = body.processes?.find((p) => p.pid === pid && typeof p.reason === 'string');
    if (!killed) return null;
    const pages = Math.max(killed.rpages ?? 0, killed.lifetimeMax ?? 0);
    return { peak_mb: Math.round((pages * (body.memoryStatus?.pageSize ?? PAGE)) / MIB), reason: killed.reason! };
  });
}

const WAITING = /^(?:__psynch_|__semwait_signal|semaphore_|mach_msg|__wait4|wait4|kevent|__select|poll|__ulock_wait|__workq_kernreturn|__sigsuspend|nanosleep|__read_nocancel|read)\b/;
interface Line { depth: number; count: number; text: string }
const named = (text: string): string => (/^.*?\(in [^)]*\)/.exec(text)?.[0] ?? text).replace(/\s+/g, ' ');

export function busiestThread(sample: string, own: (line: string) => boolean): Busy {
  const threads: { name: string; lines: Line[] }[] = [];
  for (const raw of sample.split('\n')) {
    const m = /^(\s*[+!:| ]*?)(\d+) (.*)$/.exec(raw);
    if (!m || !raw.startsWith('    ')) continue;
    const text = m[3]!.trim();
    if (/^Thread_\d+/.test(text) && m[1]!.trim() === '') threads.push({ name: text.split(/\s{2,}/)[0]!, lines: [] });
    else threads.at(-1)?.lines.push({ depth: m[1]!.length, count: Number(m[2]), text });
  }
  let best: Busy = { thread: 'none read', frames: [], top: null };
  let most = -1;
  for (const t of threads) {
    const busy = t.lines.filter((l, i) => !(t.lines[i + 1] && t.lines[i + 1]!.depth > l.depth) && !WAITING.test(l.text)).reduce((n, l) => n + l.count, 0);
    if (busy <= most) continue;
    most = busy;
    const path = heaviestPath(t.lines).reverse();
    const top = path.find((l) => own(l.text));
    best = { thread: t.name, frames: path.map((l) => named(l.text)), top: top ? named(top.text) : null };
  }
  return best;
}
function heaviestPath(lines: readonly Line[]): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < lines.length;) {
    out.push(lines[i]!);
    let next = -1;
    for (let j = i + 1; j < lines.length && lines[j]!.depth > lines[i]!.depth; j++) {
      if (lines[j]!.depth === lines[i + 1]!.depth && (next < 0 || lines[j]!.count > lines[next]!.count)) next = j;
    }
    if (next < 0) break;
    i = next;
  }
  return out;
}

const HOMES = /\/(?:Users|home)\/[^/\s"']+(?=\/)/g;
export const withoutHomes = (text: string): string => text.replace(HOMES, '~');
