import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { REPO, inconclusive, isObject, putEvidence, useBinary, useTemp } from '../499/video/helpers.ts';
import { BOARD, DOC, answered, boardOf, evalPixels, importCall, present, scenario, sha256, show, showRun, snapshot, type JsonObject } from '../1488/helpers.ts';
import { PROFILE_NAME, idat, intakeOf, keptFixtures, madeByColor, p3Profile, pngOf, workerJobs } from './helpers.ts';

const temp = useTemp('2380-budgets');
// deadline: twelve intakes of a 12-megapixel picture and a small board, far under an hour on a loaded machine
const TIMEOUT = 3_600_000;
const LIMIT_MS = 300;
const RUNS = 5;
const PHOTO: [number, number] = [4000, 3000];

const showBin = useBinary('deep-show');

function photo(): Uint8Array {
  const [w, h] = PHOTO;
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      rgb[o] = Math.floor((x * 255) / (w - 1));
      rgb[o + 1] = Math.floor((y * 255) / (h - 1));
      rgb[o + 2] = 96 + (((x >> 3) ^ (y >> 3)) & 63);
    }
  }
  return rgb;
}

interface Timed { ms: number; replies: JsonObject[]; pid: number }
function timedRun(bin: string, evidence: string, file: string, what: string): Timed {
  const input = `${JSON.stringify(scenario(evidence, [importCall(file), { call: 'workers' }]))}\n`;
  const at = performance.now();
  // deadline: one intake of a 12-megapixel picture, bounded so a hang fails the run
  const run = spawnSync(bin, ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - at;
  expect(run.status, `${what}: deep-show run exits 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((run.stdout ?? '').trim()) as JsonObject;
  expect(answer['ok'], `${what}: deep-show run answers ok: ${show(answer)}`).toBe(true);
  return { ms, replies: (answer['replies'] ?? []) as JsonObject[], pid: run.pid };
}

describe('AC6 #2380.9972c904 budgets: a 12-megapixel conversion under 300 ms off the UI thread, and sRGB and untagged pictures gain no work', () => {
  it('AC6 #2380.9972c904 converting a 12-megapixel Display P3 photo at intake takes under 300 ms once, in the decode worker, judged by judgeLimit on five runs: FAIL fails, anything off the reference Mac INCONCLUSIVE', async () => {
    const bin = showBin();
    const dir = temp();
    const [w, h] = PHOTO;
    const data = idat(w, h, photo(), 3, 1);
    const plain = join(dir, 'photo-untagged.png');
    const tagged = join(dir, 'photo-p3.png');
    writeFileSync(plain, pngOf(w, h, new Uint8Array(0), { kind: 'none' }, 3, data));
    writeFileSync(tagged, pngOf(w, h, new Uint8Array(0), { kind: 'icc', name: PROFILE_NAME, profile: p3Profile() }, 3, data));
    const plainSha = sha256(readFileSync(plain));
    const taggedSha = sha256(readFileSync(tagged));
    const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as {
      fingerprint: () => Record<string, unknown>; idleMark: () => unknown; idleSince: (m: unknown) => number | null;
      judgeLimit: (i: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: { start: number; end: number }[]; idle: (number | null)[] }) => { status: string; reason?: string };
    };
    const pair = (k: number): number => {
      const a = timedRun(bin, join(dir, `evidence-a${k}`), plain, `run ${k}, the untagged photo`);
      const kept = intakeOf(a.replies[0], join(dir, `evidence-a${k}`), plain, `run ${k}, the untagged photo`);
      expect(kept.sha, `run ${k}: the untagged photo is kept as it is`).toBe(plainSha);
      const b = timedRun(bin, join(dir, `evidence-b${k}`), tagged, `run ${k}, the Display P3 photo`);
      const made = intakeOf(b.replies[0], join(dir, `evidence-b${k}`), tagged, `run ${k}, the Display P3 photo`);
      expect(made.sha, `run ${k}: the Display P3 photo is converted at intake`).not.toBe(taggedSha);
      expect(madeByColor(made.asset)?.['from'], `run ${k}: made_by.color.from names the profile: ${show(made.asset['made_by'])}`).toBe(PROFILE_NAME);
      const pid = isObject(made.reply['worker']) ? made.reply['worker']['pid'] : undefined;
      expect(pid !== b.pid, `run ${k}: the intake ran in a process apart from deep-show's ${b.pid}, not on its thread`).toBe(true);
      const jobs = workerJobs(b.replies[1]!, pid, `run ${k}`);
      expect(jobs.some((j) => typeof j.decodes === 'number' && j.decodes >= 1), `run ${k}: the conversion decoded the photo in the decode worker: ${JSON.stringify(jobs).slice(0, 1200)}`).toBe(true);
      rmSync(join(dir, `evidence-a${k}`), { recursive: true, force: true });
      rmSync(join(dir, `evidence-b${k}`), { recursive: true, force: true });
      return b.ms - a.ms;
    };
    pair(0);
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const start = loadavg()[0]!;
      const mark = idleMark();
      runs.push(pair(k));
      idle.push(idleSince(mark));
      loads.push({ start, end: loadavg()[0]! });
    }
    const machine = fingerprint();
    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `AC6 #2380.9972c904 the 12-megapixel Display P3 intake less the untagged one, five runs: ${runs.map((r) => r.toFixed(1)).join(', ')} ms against ${LIMIT_MS} ms, idle cores ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, on ${String(machine['model'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status !== 'PASS') inconclusive(told);
  }, TIMEOUT);

  it('AC6 #2380.9972c904 a document of sRGB and untagged pictures gains no work over the merge base: the decode worker runs only probes, each with a decode count of 0, and nothing is converted', () => {
    const bin = showBin();
    const dir = temp();
    const evidence = join(dir, 'evidence');
    const [untagged, srgb] = keptFixtures();
    const pictures = [{ id: 'untagged', bytes: untagged!.bytes }, { id: 'srgb', bytes: srgb!.bytes }].map((p, k) => {
      const file = join(dir, `${p.id}.png`);
      writeFileSync(file, p.bytes);
      return { ...p, file, sha: putEvidence(evidence, p.bytes), box: [20 + 110 * k, 75, 90, 90] };
    });
    const items = pictures.map((p, k): JsonObject => ({ id: p.id, kind: 'image@1', layer: 'main', name: p.id, order: `a${k}`, params: { asset: p.sha, box: p.box, fit: 'contain', alt: `The #2380 suite's ${p.id} picture` } }));
    const doc = boardOf('kept', BOARD, items, Object.fromEntries(pictures.map((p) => [p.id, p.sha])));
    const replies = answered(showRun(bin, scenario(evidence, [...pictures.map((p) => importCall(p.file)), present(DOC.a, doc), evalPixels(DOC.a, 0), { call: 'workers' }])), 'the intakes of an untagged and an sRGB PNG, a board that draws both, then workers') as JsonObject[];
    pictures.forEach((p, k) => {
      const i = intakeOf(replies[k], evidence, p.file, `the ${p.id} PNG`);
      expect(i.sha, `the ${p.id} PNG is kept as it is`).toBe(p.sha);
    });
    const drawn = snapshot(evidence, replies[pictures.length + 1]!);
    expect(typeof drawn === 'string' ? drawn : '', 'the board is drawn').toBe('');
    const listed = replies[pictures.length + 2]!;
    const pid = isObject(replies[0]!['worker']) ? replies[0]!['worker']['pid'] : undefined;
    const jobs = workerJobs(listed, pid, 'the board of sRGB and untagged pictures');
    const extra = jobs.filter((j) => j.op !== 'probe' || j.decodes !== 0);
    expect(extra, `the decode worker did no work beyond the merge base's probes: ${JSON.stringify(jobs).slice(0, 1500)}`).toEqual([]);
    console.log(`AC6 #2380.9972c904 the board's decode worker jobs: ${JSON.stringify(jobs)}`);
  }, TIMEOUT);
});
