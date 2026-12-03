import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test, type TestContext } from 'vitest';
import { flatPng, p99, putEvidence, runCanvas, scratch, useApp, type Report } from './helpers.ts';

const FRAME_MS = 16.7;
const DECODE_MS = 500;
const HANDOVER_MS = 5_000;
const RUN_MS = 20_000;
const W = 640;
const H = 400;

const app = useApp();
const work = scratch('run');
const evidence = join(work, 'evidence');
const OLD = putEvidence(evidence, flatPng(W, H, [200, 40, 40]));
const NEW = putEvidence(evidence, flatPng(W, H, [40, 180, 60]));

function revision(rev: number, picture: string) {
  return {
    doc: 'board',
    rev,
    rect: [0, 0, W, H],
    layers: [{ layer: 'photo', owner: 'you', band: 'user', outline: false, items: ['p1'], picture }],
  };
}

function scenario(name: string): string {
  const file = join(work, `${name}.json`);
  writeFileSync(file, JSON.stringify({
    evidence,
    window: [W, H],
    decode_ms: DECODE_MS,
    run_ms: RUN_MS,
    revisions: [
      { at_ms: 0, presented: revision(1, OLD) },
      { at_ms: HANDOVER_MS, presented: revision(2, NEW) },
    ],
  }));
  return file;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((s, i) => s === b[i]);
const label = (pictures: string[]) => `[${pictures.map((s) => (s === OLD ? 'old' : s === NEW ? 'new' : s.slice(0, 8))).join(', ')}]`;

interface Verdict {
  misses: string[];
  readings: Record<string, unknown>;
}

function judge(report: Report): Verdict {
  const handed = report.handed.find((h) => h.rev === 2);
  if (!handed) return { misses: [`revision 2 was never handed over in ${RUN_MS} ms (${report.frames.length} frames)`], readings: {} };
  const at = report.frames.findIndex((f) => f.frame === handed.frame);
  const before = report.frames[at];
  if (!before) return { misses: [`frame ${handed.frame}, the one revision 2 was handed over after, is not in the report`], readings: {} };
  const misses: string[] = [];
  if (!same(before.pictures, [OLD])) misses.push(`the old picture was not on screen in frame ${handed.frame}, the one revision 2 was handed over after: it painted ${label(before.pictures)}`);
  const arrivedAt = report.frames.findIndex((f, i) => i > at && f.pictures.includes(NEW));
  let end = arrivedAt;
  let span = Number.NaN;
  if (arrivedAt < 0) {
    misses.push(`the new picture never arrived: no frame after ${handed.frame} painted it in ${RUN_MS} ms`);
    end = report.frames.findLastIndex((f) => f.at_ms < before.at_ms + DECODE_MS);
  } else {
    if (arrivedAt - at < 2) misses.push(`no frame painted the old picture while the new one decoded: frame ${handed.frame} was handed revision 2 and frame ${report.frames[arrivedAt]!.frame} already painted the new picture`);
    const gap = report.frames.slice(at + 1, arrivedAt).find((f) => !same(f.pictures, [OLD]));
    if (gap) misses.push(`the old picture left before the new one arrived: frame ${gap.frame} painted ${label(gap.pictures)}`);
    const arrived = report.frames[arrivedAt]!;
    if (!same(arrived.pictures, [NEW])) misses.push(`the frame the new picture arrived in painted ${label(arrived.pictures)}, not [new]`);
    const after = report.frames[arrivedAt + 1];
    span = after ? after.at_ms - before.at_ms : Number.NaN;
    if (!(span >= DECODE_MS)) misses.push(`the picture arrived ${span} ms after the handover, so the planted ${DECODE_MS} ms decode did not run while it was measured`);
  }
  const during = report.frames.slice(at, Math.max(at, end) + 1);
  const cpu = during.map((f) => f.cpu_ms);
  const p = p99(cpu);
  if (!(p < FRAME_MS)) misses.push(`frame time at p99 is ${p.toFixed(1)} ms over the ${during.length} frames from the handover to the new picture, not under ${FRAME_MS} ms (worst frame ${Math.max(...cpu).toFixed(1)} ms)`);
  const walls = during.slice(1).map((f, i) => f.at_ms - during[i]!.at_ms);
  return {
    misses,
    readings: {
      handover_frame: handed.frame,
      arrived_frame: arrivedAt < 0 ? null : report.frames[arrivedAt]!.frame,
      frames_while_decoding: during.length,
      decode_span_ms: Number.isNaN(span) ? null : Number(span.toFixed(1)),
      ui_thread_cpu_p99_ms: Number(p.toFixed(2)),
      ui_thread_cpu_max_ms: Number(Math.max(...cpu).toFixed(2)),
      frame_interval_p99_ms: walls.length ? Number(p99(walls).toFixed(2)) : null,
      frames_in_run: report.frames.length,
    },
  };
}

function onlyOnMacos(ctx: TestContext): void {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: GPUI's frame time is read in the app's real window, macOS only; this is ${process.platform}`);
}

describe('#1485 AC3: a planted 500 ms decode keeps frame time under 16.7 ms at p99, and the old picture stays until the new one arrives', () => {
  test('the app as built: decoded off the UI thread', async (ctx) => {
    onlyOnMacos(ctx);
    const verdict = judge(runCanvas(app(), scenario('honest'), undefined));
    await ctx.annotate(JSON.stringify(verdict));
    expect(verdict.misses).toEqual([]);
  }, 900_000);

  test('the merge base, planted decodes_in_place, blocks for 500 ms and fails on frame time', async (ctx) => {
    onlyOnMacos(ctx);
    const verdict = judge(runCanvas(app(), scenario('planted'), 'decodes_in_place'));
    await ctx.annotate(JSON.stringify(verdict));
    expect(verdict.misses.filter((m) => /^frame time at p99 is /.test(m))).toHaveLength(1);
  }, 900_000);
});
