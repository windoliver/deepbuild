import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertionFails, checkout, FRAME_MS, isWebm, journey, journeyPath, NODE, openWorld, REPO, runOptions, VIEWPORT } from '../helpers.ts';
import { budgetsText, budgetsTextAt } from '../../../../scripts/budget-tasks.mjs';

const JOURNEY = 'checkout';
const EVIDENCE_LIMIT_BYTES = 20_000_000;
const ADDED_LIMIT_PCT = 10;
const FPS = 15;
const FPS_TOLERANCE = 0.5;
const MIN_FRAMES = 3;
const RUNS = 5;

interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Load { start: number; end: number }
const benchmark = async (): Promise<{ references: { name: string; model: string; chip: string; memoryBytes: number }[]; fingerprint(): Machine }> => import(join(REPO, 'scripts/benchmark.mjs'));
const oneMinuteLoad = (): number => loadavg()[0]!;
const described = (m: Machine): string =>
  `${m.model} / ${m.chip} / ${m.memoryBytes === null ? 'unknown' : m.memoryBytes / 2 ** 30} GiB, macOS ${m.macosBuild}, power ${m.power}, Low Power Mode ${m.lowPowerMode}, thermal state ${m.thermalState}`;
const blockOffTheReferenceMac = async (): Promise<Machine> => {
  const { references, fingerprint } = await benchmark();
  const machine = fingerprint();
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes))
    throw Error(`BLOCKED: #37 AC16's budgets count only on one of the design's four reference Macs, in the local preflight, and this machine isn't one: ${described(machine)}`);
  return machine;
};
function whyOnlyAReading(machines: Machine[], loads: Load[]): string[] {
  const why = new Set<string>();
  for (const m of machines) {
    if (m.power !== 'ac') why.add(`power is ${m.power ?? 'unknown'}, not mains`);
    if (m.lowPowerMode !== false) why.add(`Low Power Mode is ${m.lowPowerMode === null ? 'unknown' : 'on'}`);
    if (m.thermalState !== 'nominal') why.add(`thermal state is ${m.thermalState ?? 'unknown'}, not nominal`);
  }
  const cores = availableParallelism();
  const highest = Math.max(...loads.flatMap((l) => [l.start, l.end]));
  if (!Number.isFinite(highest)) why.add('the load at each run\'s start and end was not read');
  else if (highest > cores) why.add(`the one-minute load reached ${highest.toFixed(1)} at a run's start or end, above the ${cores} cores`);
  return [...why];
}
function inconclusiveUnlessFit(unfit: string[], judge: () => void): void {
  if (!unfit.length) return judge();
  let verdict = 'the reading would pass';
  try { judge(); } catch (error) { verdict = `the reading would not pass: ${(error as Error).message.split('\n')[0]}`; }
  throw Error(`INCONCLUSIVE: a reading, not a budget result, because ${unfit.join('; ')}; ${verdict}`);
}

function judgeByTheTimingRule(name: string, readings: number[], limit: number): void {
  const margin = Math.max(0.05, (Math.max(...readings) - Math.min(...readings)) / limit);
  const shown = `${name}: ${readings.map((r) => r.toFixed(2)).join(', ')} against ${limit} (margin ${(margin * 100).toFixed(1)}% of the limit)`;
  console.log(shown);
  if (readings.every((r) => r <= limit)) return;
  expect(readings.every((r) => r > limit * (1 + margin)), `FAIL ${shown}`).toBe(false);
  throw Error(`INCONCLUSIVE ${shown}`);
}

interface VideoTrack { width: number; height: number; framesMs: number[] }
interface StepSpan { startMs: number; endMs: number }

function webmTrack(bytes: Uint8Array): VideoTrack {
  const b = Buffer.from(bytes);
  const vint = (at: number, keepMarker: boolean): { value: number; length: number; unknown: boolean } => {
    const first = b[at]!;
    let length = 1;
    while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++;
    if (length > 8) throw Error(`bad EBML length at ${at}`);
    let value = keepMarker ? first : first & (0xff >> length);
    let allOnes = value === (0xff >> length);
    for (let i = 1; i < length; i++) { value = value * 256 + b[at + i]!; if (b[at + i] !== 0xff) allOnes = false; }
    return { value, length, unknown: !keepMarker && allOnes };
  };
  const uint = (at: number, size: number): number => { let v = 0; for (let i = 0; i < size; i++) v = v * 256 + b[at + i]!; return v; };
  const MASTERS = new Set([0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0xe0, 0x1f43b675, 0xa0]);
  let scale = 1_000_000;
  let cluster = 0;
  let entry: { number: number; type: number; width: number; height: number } | null = null;
  const entries: { number: number; type: number; width: number; height: number }[] = [];
  const blocks: { track: number; tick: number }[] = [];
  for (let at = 0; at < b.length;) {
    const id = vint(at, true); at += id.length;
    const size = vint(at, false); at += size.length;
    if (MASTERS.has(id.value)) {
      if (id.value === 0xae) entries.push(entry = { number: 0, type: 0, width: 0, height: 0 });
      continue;
    }
    if (size.unknown) throw Error(`unknown-size element 0x${id.value.toString(16)} at ${at}`);
    const data = at;
    at += size.value;
    if (id.value === 0x2ad7b1) scale = uint(data, size.value);
    else if (id.value === 0xe7) cluster = uint(data, size.value);
    else if (entry && id.value === 0xd7) entry.number = uint(data, size.value);
    else if (entry && id.value === 0x83) entry.type = uint(data, size.value);
    else if (entry && id.value === 0xb0) entry.width = uint(data, size.value);
    else if (entry && id.value === 0xba) entry.height = uint(data, size.value);
    else if (id.value === 0xa3 || id.value === 0xa1) {
      const track = vint(data, false);
      blocks.push({ track: track.value, tick: cluster + b.readInt16BE(data + track.length) });
    }
  }
  const video = entries.find((e) => e.type === 1);
  if (!video) throw Error('the WebM file has no video track');
  const framesMs = blocks.filter((x) => x.track === video.number).map((x) => (x.tick * scale) / 1e6).sort((x, y) => x - y);
  return { width: video.width, height: video.height, framesMs };
}

function mp4Track(bytes: Uint8Array): VideoTrack {
  const b = Buffer.from(bytes);
  const tracks: { width: number; height: number; handler: string; timescale: number; deltas: number[] }[] = [];
  const walk = (from: number, to: number): void => {
    for (let at = from; at + 8 <= to;) {
      let size = b.readUInt32BE(at);
      const type = b.toString('latin1', at + 4, at + 8);
      let head = 8;
      if (size === 1) { size = Number(b.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = to - at;
      const body = at + head, end = at + size;
      const track = tracks[tracks.length - 1];
      if (type === 'trak') { tracks.push({ width: 0, height: 0, handler: '', timescale: 0, deltas: [] }); walk(body, end); }
      else if (['moov', 'mdia', 'minf', 'stbl'].includes(type)) walk(body, end);
      else if (track && type === 'tkhd') { track.width = b.readUInt32BE(end - 8) / 65536; track.height = b.readUInt32BE(end - 4) / 65536; }
      else if (track && type === 'hdlr') track.handler = b.toString('latin1', body + 8, body + 12);
      else if (track && type === 'mdhd') track.timescale = b.readUInt32BE(body + (b[body] === 1 ? 20 : 12));
      else if (track && type === 'stts') {
        const count = b.readUInt32BE(body + 4);
        for (let i = 0; i < count; i++) { const n = b.readUInt32BE(body + 8 + i * 8); const d = b.readUInt32BE(body + 12 + i * 8); for (let k = 0; k < n; k++) track.deltas.push(d); }
      }
      at = end;
    }
  };
  walk(0, b.length);
  const video = tracks.find((t) => t.handler === 'vide');
  if (!video || !video.timescale) throw Error('the MP4 file has no video track with a timescale');
  const framesMs = [0];
  for (const d of video.deltas.slice(0, -1)) framesMs.push(framesMs[framesMs.length - 1]! + (d * 1000) / video.timescale);
  return { width: video.width, height: video.height, framesMs };
}

function videoTrack(bytes: Uint8Array): VideoTrack {
  if (isWebm(bytes)) return webmTrack(bytes);
  if (Buffer.from(bytes).toString('latin1', 4, 8) === 'ftyp') return mp4Track(bytes);
  throw Error('the run\'s video is neither WebM nor MP4');
}
const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

function expectVideoAt720pAnd15FpsOverTheRun(track: VideoTrack, steps: readonly StepSpan[], label: string): number {
  expect({ width: track.width, height: track.height }, `${label}: the video is 720p, the fixed viewport`).toEqual(VIEWPORT);
  expect(steps.length, `${label}: the run recorded its steps`).toBeGreaterThan(0);
  const firstStepEndMs = steps[0]!.endMs;
  const runEndMs = Math.max(...steps.map((s) => s.endMs));
  const frames = track.framesMs;
  expect(frames.length, `${label}: the video has at least ${MIN_FRAMES} frames, two gaps to read its frame rate from`).toBeGreaterThanOrEqual(MIN_FRAMES);
  expect(frames[0]!, `${label}: the video's frames start by the end of the run's first step (${firstStepEndMs} ms in the video)`).toBeLessThanOrEqual(firstStepEndMs + FRAME_MS);
  expect(frames[frames.length - 1]!, `${label}: the video's frames reach the end of the run's last step (${runEndMs} ms in the video)`).toBeGreaterThanOrEqual(runEndMs - 2 * FRAME_MS);
  const spanMs = frames[frames.length - 1]! - frames[0]!;
  const gaps = frames.slice(1).map((t, i) => t - frames[i]!);
  const fps = 1000 / median(gaps);
  const overallFps = ((frames.length - 1) * 1000) / spanMs;
  const framesAtFps = spanMs / FRAME_MS;
  const read = `${frames.length} frames over ${spanMs.toFixed(0)} ms, median frame gap ${median(gaps).toFixed(1)} ms, ${fps.toFixed(2)} fps by the median gap, ${overallFps.toFixed(2)} fps over the span`;
  expect(Math.abs(fps - FPS), `${label}: the video runs at ${FPS} fps (${read})`).toBeLessThanOrEqual(FPS_TOLERANCE);
  expect(Math.abs(frames.length - 1 - framesAtFps), `${label}: the video holds ${FPS} frames a second over its whole span, within one frame (${read}; ${framesAtFps.toFixed(1)} gaps at ${FPS} fps)`).toBeLessThanOrEqual(1);
  return fps;
}

interface Measured { evidenceBytes: number; files: number; playwrightMs: number; totalMs: number; wallMs: number; addedPct: number }

function storedFiles(root: string): { sha: string; size: number }[] {
  if (!existsSync(root)) return [];
  const files: { sha: string; size: number }[] = [];
  for (const dir of readdirSync(root)) {
    if (!/^[0-9a-f]{2}$/.test(dir) || !statSync(join(root, dir)).isDirectory()) continue;
    for (const name of readdirSync(join(root, dir))) if (/^[0-9a-f]{62}$/.test(name)) files.push({ sha: dir + name, size: statSync(join(root, dir, name)).size });
  }
  return files;
}

async function measuredRun(label: string): Promise<Measured> {
  const { runJourney, playwrightTime } = await journey();
  const w = await openWorld();
  try {
    const dir = checkout();
    const started = performance.now();
    const run = await runJourney(runOptions(w, dir, journeyPath(JOURNEY)));
    const ended = performance.now();
    const wallMs = ended - started;
    expect(run.outcome, `${label}: the ${JOURNEY} journey passes on the working build: ${JSON.stringify(run.failures)}`).toBe('passed');

    const files = storedFiles(join(w.dir, 'evidence'));
    const held = new Set(files.map((f) => f.sha));
    const named = [run.video, run.trace, run.script, run.recording, ...run.steps.map((s) => s.screenshot), ...run.endState.map((e) => e.screenshot), ...run.evidence]
      .filter((sha): sha is string => typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha));
    for (const sha of named) expect(held.has(sha), `${label}: ${sha}, which the run names, is in its evidence store`).toBe(true);
    for (const f of files) expect((await w.evidence.get(f.sha))?.size, `${label}: the store records ${f.sha}'s size as on disk`).toBe(f.size);
    const evidenceBytes = files.reduce((sum, f) => sum + f.size, 0);

    expect(run.video, `${label}: the run stored its video`).toMatch(/^[0-9a-f]{64}$/);
    const track = videoTrack(await w.evidence.read(run.video!));
    const fps = expectVideoAt720pAnd15FpsOverTheRun(track, run.steps, label);

    const playwrightMs = playwrightTime(run);
    const totalMs = run.timing.total;
    expect(playwrightMs, `${label}: Playwright's own time is measured`).toBeGreaterThan(0);
    expect(playwrightMs, `${label}: Playwright's own time is part of the run's`).toBeLessThanOrEqual(totalMs);
    expect(started + totalMs, `${label}: the run's time is within the call's wall clock (${wallMs.toFixed(0)} ms)`).toBeLessThanOrEqual(ended);
    const addedPct = ((totalMs - playwrightMs) / playwrightMs) * 100;
    console.log(`${label}: evidence ${evidenceBytes} bytes in ${files.length} files; video ${track.width}×${track.height}, ${track.framesMs.length} frames at ${fps.toFixed(2)} fps; `
      + `Playwright ${playwrightMs.toFixed(0)} ms, run ${totalMs.toFixed(0)} ms, call ${wallMs.toFixed(0)} ms; the runner adds ${addedPct.toFixed(2)}%`);
    return { evidenceBytes, files: files.length, playwrightMs, totalMs, wallMs, addedPct };
  } finally {
    await w.close();
  }
}

const framesEvery = (gapMs: number, untilMs: number): number[] => {
  const frames: number[] = [];
  for (let i = 0; i * gapMs <= untilMs; i++) frames.push(Math.round(i * gapMs));
  return frames;
};

type Task = { id: string; command: string[]; initialReason?: string };

describe('AC16 #37.2f7f3193 budgets on the reference Mac in the local preflight, compared with the merge base: a journey run\'s evidence under 20 MB (video at 720p and 15 fps); the runner adds under 10% to Playwright\'s own time', () => {
  it('AC16 the perf lane has a #37 first-measurement task for a journey run, valid against the merge base\'s budgets, whose command runs and exits 0', async () => {
    const { validateBudgets } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): void };
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] };
    const base = execFileSync('/usr/bin/git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)));
    const tasks = current.tasks.filter((t) => /#37\b/.test(t.initialReason ?? ''));
    expect(tasks.length, 'benchmarks/budgets.json has a task whose first-measurement reason names issue #37').toBeGreaterThan(0);
    for (const task of tasks) {
      expect(task.command[0], `${task.id} runs with node`).toBe('node');
      execFileSync(NODE, task.command.slice(1), { cwd: REPO, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 });
    }
  }, 600_000);

  it(`AC16 on the reference Mac, every ${JOURNEY} journey run's evidence is under 20 MB with its video at 720p and 15 fps from the run's first step to its last, and the runner adds under 10% to Playwright's own time (five runs after a warm-up, by the timing rule)`, async () => {
    const before = await blockOffTheReferenceMac();
    const runs = [await measuredRun('warm-up')];
    const loads: Load[] = [];
    for (let i = 1; i <= RUNS; i++) {
      const start = oneMinuteLoad();
      runs.push(await measuredRun(`run ${i}`));
      loads.push({ start, end: oneMinuteLoad() });
    }
    const after = (await benchmark()).fingerprint();
    console.log(`AC16 at the start ${described(before)}; at the end ${described(after)}; one-minute load at each timed run's start→end: ${loads.map((l) => `${l.start.toFixed(1)}→${l.end.toFixed(1)}`).join(', ')}`);
    for (const [i, r] of runs.entries())
      expect(r.evidenceBytes, `${i ? `run ${i}` : 'the warm-up run'}'s evidence (${r.files} files) is under ${EVIDENCE_LIMIT_BYTES} bytes`).toBeLessThan(EVIDENCE_LIMIT_BYTES);
    inconclusiveUnlessFit(whyOnlyAReading([before, after], loads), () => judgeByTheTimingRule('AC16 the runner\'s addition (% of Playwright\'s own time)', runs.slice(1).map((r) => r.addedPct), ADDED_LIMIT_PCT));
  }, 3_600_000);

  it('AC16 (wrong program) a half-second run\'s video at 720p and 15 fps passes the video check, while one at 25 fps, at 800×450, stopped after its first frames, starting after the first step, with frames only where the page changed, with its still frames dropped or of two frames each fails it', async () => {
    const steps: StepSpan[] = [{ startMs: 2, endMs: 60 }, { startMs: 61, endMs: 140 }, { startMs: 141, endMs: 470 }];
    const halfSecond = framesEvery(1000 / FPS, 540);
    expectVideoAt720pAnd15FpsOverTheRun({ ...VIEWPORT, framesMs: halfSecond }, steps, 'a half-second run at 15 fps');
    const wrong: [string, VideoTrack, RegExp][] = [
      ['a video at 25 fps', { ...VIEWPORT, framesMs: framesEvery(40, 540) }, /runs at 15 fps/],
      ['a video scaled to 800×450', { width: 800, height: 450, framesMs: halfSecond }, /is 720p/],
      ['a video stopped after its first three frames', { ...VIEWPORT, framesMs: halfSecond.slice(0, 3) }, /reach the end of the run's last step/],
      ['a video starting after the run\'s first step', { ...VIEWPORT, framesMs: halfSecond.filter((t) => t >= 200) }, /start by the end of the run's first step/],
      ['a video with frames only where the page changed', { ...VIEWPORT, framesMs: [0, 16, 33, 50, 141, 158, 175, 300, 316, 470, 486] }, /runs at 15 fps/],
      ['a video on the 15 fps grid with its still frames dropped', { ...VIEWPORT, framesMs: halfSecond.filter((_, i) => i < 3 || i % 3 === 0 || i === halfSecond.length - 1) }, /holds 15 frames a second over its whole span/],
      ['a video of two frames', { ...VIEWPORT, framesMs: [0, 470] }, /at least 3 frames/],
    ];
    for (const [what, track, message] of wrong) {
      const error = await assertionFails(() => { expectVideoAt720pAnd15FpsOverTheRun(track, steps, what); });
      expect(error.message, what).toMatch(message);
    }
  });
});
