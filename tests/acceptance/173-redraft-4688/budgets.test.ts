import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DISPLAY, ID, REPO, arr, boxesDoc, decide, liveCall, median, num, obj, passNames, runGpu, shown, skipOffMac, timedRuns, useDir, useGpu, viewOf, writeJson,
  type Json, type JsonObject, type Timed,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

const ANTIALIAS: JsonObject = { mode: 'antialias', window: 8 };
const UPSCALE: JsonObject = { mode: 'upscale', window: 8, scale: 0.67 };
const MOVING_FRAMES = 120;
const SETTLED_FROM = 30;
const MEASURED_AT_LEAST = 30;
const STILL_FRAMES = 90;
const MEMORY_FRAMES = 40;
const RESOLVE = 'look.history';

interface LiveRun { on: JsonObject[]; off: JsonObject[]; upscale: JsonObject[]; still: JsonObject[] }
let live: Promise<Timed<LiveRun>[]> | undefined;

function liveOnce(): LiveRun {
  const out = dir();
  const moving = writeJson(out, 'moving', boxesDoc('An orbit of 48 boxes', true));
  const still = writeJson(out, 'still', boxesDoc('48 boxes at rest', false));
  const replies = runGpu(gpu(), out, [
    liveCall(moving, ANTIALIAS, MOVING_FRAMES, ['passes']),
    liveCall(moving, null, MOVING_FRAMES, ['passes']),
    liveCall(moving, UPSCALE, MEMORY_FRAMES, ['memory']),
    liveCall(still, ANTIALIAS, STILL_FRAMES, ['passes']),
  ]);
  const frames = (k: number, what: string): JsonObject[] => arr(replies[k]!['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  return { on: frames(0, 'history on'), off: frames(1, 'history off'), upscale: frames(2, 'upscale'), still: frames(3, 'still') };
}
const liveRuns = (): Promise<Timed<LiveRun>[]> => (live ??= timedRuns(liveOnce));

describe(`${ID} frame history's budgets on the reference Mac`, () => {
  it(`${ID} the resolve over an 8-frame window adds under 1 ms of GPU at 1080p`, async (ctx) => {
    skipOffMac(ctx);
    const runs = await liveRuns();
    const added = runs.map(({ result }, r) => {
      const on = result.on.slice(SETTLED_FROM);
      const off = result.off.slice(SETTLED_FROM);
      for (const [side, frames] of [['on', on], ['off', off]] as const) {
        const sources = new Set(frames.map((f) => String(f['gpu_source'])));
        if (!sources.has('timestamps') || sources.size !== 1) ctx.skip(`INCONCLUSIVE: run ${r + 1}, history ${side}: the GPU time comes from ${[...sources].join(', ')}, not the GPU's timestamps`);
      }
      const base = viewOf(result.off[0]!, `run ${r + 1}, history off, the view's first frame`);
      expect(base.history, 'with history off the view keeps no window').toBe(0);
      const rungs = new Set<string>();
      const resolve: number[] = [];
      for (const [k, f] of on.entries()) {
        const v = viewOf(f, `run ${r + 1}, history on, frame ${k + SETTLED_FROM}`);
        expect(v.drawn, `run ${r + 1}, history on, frame ${k + SETTLED_FROM}: the moving view draws`).toBe(true);
        expect(v.history, `run ${r + 1}, history on, frame ${k + SETTLED_FROM}: an 8-frame window`).toBe(8);
        const passes = arr(f['passes'], `run ${r + 1}, history on, frame ${k + SETTLED_FROM}: passes`).map((p) => obj(p, 'a pass')).filter((p) => p['name'] === RESOLVE);
        expect(passes.length, `run ${r + 1}, history on, frame ${k + SETTLED_FROM}: the resolve ran once`).toBe(1);
        rungs.add(`${v.rung} at ${v.scale}`);
        if (v.scale === base.scale) resolve.push((num(passes[0]!['end_ns'], 'end_ns') - num(passes[0]!['start_ns'], 'start_ns')) / 1e6);
      }
      for (const [k, f] of off.entries()) {
        const v = viewOf(f, `run ${r + 1}, history off, frame ${k + SETTLED_FROM}`);
        expect(v.drawn, `run ${r + 1}, history off, frame ${k + SETTLED_FROM}: the moving view draws`).toBe(true);
        expect(passNames(f), `run ${r + 1}, history off, frame ${k + SETTLED_FROM}: no resolve`).not.toContain(RESOLVE);
      }
      const gpuOf = (frames: JsonObject[], side: string): number[] => frames.map((f, k) => num(f['gpu_ms'], `run ${r + 1}, history ${side}, frame ${k + SETTLED_FROM}: gpu_ms`));
      console.log(`${ID} run ${r + 1}: the resolve pass ${resolve.length ? median(resolve).toFixed(3) : 'unread'} ms median over ${resolve.length} frames at the class's scale ${base.scale}; rungs with history ${[...rungs].join(', ')}; frame GPU median ${median(gpuOf(on, 'on')).toFixed(3)} ms with history, ${median(gpuOf(off, 'off')).toFixed(3)} ms without`);
      expect(resolve.length, `run ${r + 1}: at least ${MEASURED_AT_LEAST} measured frames with history draw at the class's scale ${base.scale}, the scale the view without history opens at`).toBeGreaterThanOrEqual(MEASURED_AT_LEAST);
      return median(resolve);
    });
    await decide(ctx, "GPU time of the resolve pass a 1080p moving frame adds with an 8-frame antialias window, by the GPU's timestamps (median over a run's frames)", 1, 'ms', added, runs);
  },
  // deadline: six processes of a few hundred 1080p frames, shared with the next two tests, plus the build
  1_080_000);

  it(`${ID} a jump renders the castle's window of 8 frames at scale 0.67 in under 50 ms`, async (ctx) => {
    skipOffMac(ctx);
    const look = obj(JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as Json, 'the castle look');
    const seeks = [[2, 120], [122, 240], [242, 360], [362, 480], [482, 600], [602, 60]] as const;
    const call: JsonObject = {
      call: 'view3d',
      doc: join(REPO, 'packs', 'examples', 'castle.json'),
      packs: [join(REPO, 'packs', 'composites-1.0.0')],
      look: { ...look, history: UPSCALE },
      size: DISPLAY,
      fps: 30,
      from: 0,
      frames: 19,
      seeks: seeks.map(([after, to]) => ({ after, to })),
      timings: true,
    };
    const runs = await timedRuns(() => {
      const [reply] = runGpu(gpu(), dir(), [call]);
      return reply!;
    });
    const jumps = runs.map(({ result }, r) => {
      const surface = obj(result['surface'], `run ${r + 1}: surface`);
      expect(num(surface['internal_scale'], 'surface.internal_scale'), `run ${r + 1}: the window's frames render at scale 0.67`).toBeCloseTo(0.67, 2);
      expect(surface['upscale'], `run ${r + 1}: the window rebuilds the display, a temporal upscale`).toBe('temporal');
      const frames = arr(result['frames'], `run ${r + 1}: frames`).map((f, i) => obj(f, `run ${r + 1}: frames[${i}]`));
      const ms = seeks.map(([, to]) => {
        const f = frames.find((x) => x['frame'] === to);
        expect(f, `run ${r + 1}: frame ${to}, reached by a seek, is in the reply`).toBeDefined();
        const h = obj(f!['history'], `run ${r + 1}, frame ${to}: history`);
        expect(h['mode'], `run ${r + 1}, frame ${to}: drawn through the upscale window`).toBe('upscale');
        expect(arr(h['rendered'], 'rendered').length, `run ${r + 1}, frame ${to}: the jump renders the window's 8 frames: ${shown(h)}`).toBe(8);
        expect(arr(h['window'], 'window').length, `run ${r + 1}, frame ${to}: and resolves those 8: ${shown(h)}`).toBe(8);
        return num(f!['wall_ms'], `run ${r + 1}, frame ${to}: wall_ms`);
      });
      const after = frames.find((x) => x['frame'] === seeks[0][1] + 1);
      expect(arr(obj(after?.['history'] as Json, 'the frame after a jump: history')['rendered'], 'rendered').length, `run ${r + 1}: the frame played after a jump renders one grid frame`).toBe(1);
      console.log(`${ID} run ${r + 1}: the castle's jumps took ${ms.map((m) => m.toFixed(1)).join(', ')} ms`);
      return median(ms);
    });
    await decide(ctx, "a jump's wall time, from the frame's start to its pixels, rendering the castle's 8-frame window at scale 0.67 for a 1080p display (median of six jumps a run)", 50, 'ms', jumps, runs);
  },
  // deadline: six processes that open the castle and draw 19 frames each, 114 of its window frames a run
  900_000);

  it(`${ID} the window holds under 100 MB at a 1080p display`, async (ctx) => {
    skipOffMac(ctx);
    const runs = await liveRuns();
    const held = runs.map(({ result }, r) => {
      const frames = result.upscale.slice(10);
      const mb = frames.map((f, k) => {
        const v = viewOf(f, `run ${r + 1}, frame ${k + 10}`);
        expect(v.history, `run ${r + 1}, frame ${k + 10}: an 8-frame window`).toBe(8);
        expect(v.scale, `run ${r + 1}, frame ${k + 10}: rendered at the upscale's 0.67`).toBeCloseTo(0.67, 2);
        const rows = arr(f['writers'], `run ${r + 1}, frame ${k + 10}: writers`).flatMap((w) => arr(obj(w, 'a writer')['targets'], 'targets')).map((t) => obj(t, 'a target'));
        const window = rows.filter((t) => t['target'] === 'frame_history');
        expect(window.length, `run ${r + 1}, frame ${k + 10}: the memory report holds the window's row: ${shown(rows)}`).toBe(1);
        const row = window[0]!;
        const bytes = typeof row['device_bytes'] === 'number' ? row['device_bytes'] : num(row['bytes'], 'frame_history.bytes');
        return bytes / 1e6;
      });
      console.log(`${ID} run ${r + 1}: the window held ${Math.max(...mb).toFixed(2)} MB at most`);
      return Math.max(...mb);
    });
    await decide(ctx, 'what the 8-frame window holds on the device at a 1920 x 1080 display, rendering at 0.67 with upscale, at its largest over a run', 100, 'MB', held, runs);
  },
  // deadline: reads the runs the first test took, or takes them when run alone
  1_080_000);

  it(`${ID} a still scene draws nothing`, async (ctx) => {
    skipOffMac(ctx);
    const runs = await liveRuns();
    const drawn = runs.map(({ result }, r) => {
      const opened = viewOf(result.still[0]!, `run ${r + 1}, the still view's first frame`);
      expect(opened.drawn, `run ${r + 1}: the still view draws as it opens`).toBe(true);
      const rest = result.still.slice(SETTLED_FROM);
      const frames = rest.filter((f) => viewOf(f, `run ${r + 1}, a still frame`).drawn || passNames(f).length > 0);
      console.log(`${ID} run ${r + 1}: of the still view's frames ${SETTLED_FROM + 1} to ${STILL_FRAMES}, ${frames.length} drew${frames.length ? `: ${shown(frames.slice(0, 2))}` : ''}`);
      expect(frames.length, `run ${r + 1}: once at rest, a still scene with frame history on draws nothing: no view drawn and no pass`).toBe(0);
      return frames.length;
    });
    await decide(ctx, "frames the still scene draws once at rest, frames 31 to 90 of a 60 fps live view with an 8-frame window", 0, 'frames', drawn, runs);
  },
  // deadline: reads the runs the first test took, or takes them when run alone
  1_080_000);
});
