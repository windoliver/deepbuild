import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { allEvents, control, fromHere, hookRequest, makeHome, newSession, REPO, result, sendHook, startHub, tempDir, type Ev, type Hub, type Line } from '../16/helpers.ts';

export { cleanup, sleep, REPO } from '../16/helpers.ts';

export const AC1 = '#4425.22276cb7';
export const AC2 = '#4425.bd84f2d9';
export const AC3 = '#4425.51ca2d44';

export const BURST = 5000;
export const MAX_BURST_COMMITS = 50;
export const MIN_EVENTS_PER_SECOND = 10_000;
export const MAX_IDLE_WAKEUPS_PER_SECOND = 0.5;
export const MAX_IDLE_CPU_PERCENT = 0.05;
export const IDLE_SPAN_MS = 30_000;
export const SETTLE_MS = 15_000;
export const COMMIT_EACH_PLANT = 'commit-each';

export interface Point { n: number; kind: string; mode?: 'full' | 'normal'; ids?: string[] }
export interface Burst { hub: Hub; ids: string[]; points: Point[]; sendMs: number; eventsPerSecond: number; events: Ev[]; verdictIds: string[]; pointsAtLoadReply: Point[] }

export function readPoints(file: string): Point[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Point);
}

export function commitsHolding(points: readonly Point[], ids: ReadonlySet<string>): Point[] {
  return points.filter((p) => p.kind === 'commit' && (p.ids ?? []).some((id) => ids.has(id)));
}

export function machineLoad(): string {
  return `load ${loadavg().map((l) => l.toFixed(2)).join(' ')} on ${cpus().length} cores`;
}

export async function burstOfHookEvents(o: { plant?: string; verdicts?: number } = {}): Promise<Burst> {
  const home = makeHome();
  const pointsFile = join(tempDir(), 'points.jsonl');
  const hub = await startHub({ home, vfs: { points: pointsFile }, ...(o.plant ? { plant: o.plant } : {}) });
  const session = newSession(home, 'claude-code');
  const opened = await sendHook(hub.socket, fromHere(hookRequest(session, 'SessionStart')));
  if (!opened.ack) throw Error(`BLOCKED: the hub didn't acknowledge SessionStart: ${JSON.stringify(opened)}`);
  const requests = Array.from({ length: BURST }, () => fromHere(hookRequest(session, 'PreToolUse')));
  const cli = await control(hub);
  let pointsAtLoadReply: Point[] = [];
  let verdictIds: string[] = [];
  let next = 0;
  const load = o.verdicts
    ? (async () => {
        while (next < BURST / 4) await new Promise((r) => setTimeout(r, 1));
        const reply = result(await cli.call('test.load', { verdicts: o.verdicts }, 60_000));
        pointsAtLoadReply = readPoints(pointsFile);
        return reply;
      })()
    : Promise.resolve(undefined);
  const unacked: string[] = [];
  const t0 = performance.now();
  await Promise.all(Array.from({ length: 64 }, async () => {
    while (next < requests.length) {
      const request = requests[next++]!;
      const sent = await sendHook(hub.socket, request, 30_000);
      if (!sent.ack) unacked.push(`${request.id}: ${sent.end}`);
    }
  }));
  const sendMs = performance.now() - t0;
  await load;
  if (unacked.length) throw Error(`BLOCKED: the hub acknowledged ${BURST - unacked.length} of ${BURST} hook requests; first unacknowledged ${unacked[0]}`);
  const ids = requests.map((r) => r.id);
  const wanted = new Set(ids);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const committed = new Set(commitsHolding(readPoints(pointsFile), wanted).flatMap((p) => p.ids ?? []));
    if (ids.every((id) => committed.has(id))) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const events = await allEvents(cli);
  if (o.verdicts) verdictIds = events.filter((e) => e.kind === 'verdict.made').map((e) => e.id);
  cli.close();
  return { hub, ids, points: readPoints(pointsFile), sendMs, eventsPerSecond: BURST / (sendMs / 1000), events, verdictIds, pointsAtLoadReply };
}

const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
const sh = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8' }).trim();

export function notReferenceMac(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const model = sh('sysctl', '-n', 'hw.model');
  if (!REFERENCE_MACS.includes(model)) return `not a reference Mac: ${model}`;
  const batt = sh('pmset', '-g', 'batt');
  if (!/'AC Power'/.test(batt)) return `not on mains power: ${batt.split('\n')[0]}`;
  const lowPower = /^\s*(?:lowpowermode|powermode)\s+(\d)/m.exec(sh('pmset', '-g'));
  if (!lowPower) return 'Low Power Mode state unknown';
  if (lowPower[1] !== '0') return 'Low Power Mode is on';
  const therm = sh('pmset', '-g', 'therm');
  if (!/No thermal warning level/.test(therm)) return `thermal state not nominal: ${therm.replace(/\s+/g, ' ')}`;
  return null;
}

export interface Reading { spanMs: number; processes: { pid: number; instructions: number | null; cpuMs: number | null; wakeups: number | null }[] }
export async function processReader(): Promise<{ startReading(pid: number): { stop(): Reading } }> {
  return (await import(pathToFileURL(join(REPO, 'benchmarks/process-reader.mjs')).href)) as { startReading(pid: number): { stop(): Reading } };
}

export async function idleHub(): Promise<Hub> {
  return startHub({ home: makeHome() });
}

export type { Line };
