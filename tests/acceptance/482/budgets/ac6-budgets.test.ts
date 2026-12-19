import { describe, expect, it } from 'vitest';
import { decodePng, frame0, readIds, readNamed } from '../../481/helpers.ts';
import { mergeBaseGpu, writeAsset, writeJson } from '../../526/gpu/helpers.ts';
import {
  AC, FACE, HD, ITEM, TIMEOUT, bench, framesOf, generatedHeads, headDoc, inconclusive, num, obj, requireMetal, runGpu, shown, sub, tilde,
  requireReferenceMac, timedRounds, useDir, useGpu, view3dCall, type JsonObject, type Side, type Taken,
} from './helpers.ts';

const ID = AC[6];
const gpu = useGpu();
const dir = useDir();
const RUNS = 5;
const FRAMES = 130;
const KEPT = 100;
const SUBSURFACE_MS = 0.8;
const STRANDS_MS = 3;
const FIXTURES = ['face with subsurface', 'face without it', 'head with 50,000 strands', 'head without them'] as const;

interface Fixtures { docs: string[]; assets: Record<string, string> }
function fixtures(out: string): Fixtures {
  const { hair, bare } = generatedHeads();
  const a = writeAsset(out, hair.glb); const b = writeAsset(out, bare.glb);
  const doc = (name: string, sha: string, view: 'face' | 'head', subsurface: boolean, strands: boolean): string =>
    writeJson(out, name, headDoc({ sha, size: HD, view, subsurface, strands, clip: 'sway', seconds: 10 }));
  return {
    docs: [doc('face-subsurface', bare.sha, 'face', true, false), doc('face-plain', bare.sha, 'face', false, false), doc('head-strands', hair.sha, 'head', false, true), doc('head-bare', bare.sha, 'head', false, false)],
    assets: { [a.sha]: a.path, [b.sha]: b.path },
  };
}

interface Picture { rgba: Uint8Array; ids: ReturnType<typeof readIds> | null }
function pictureOf(out: string, reply: JsonObject, what: string): Picture {
  const surface = obj(reply['surface'], `${what}: surface`);
  expect(surface['msaa'], `${what} draws with 4× MSAA: ${shown(surface)}`).toBe(4);
  expect(surface['internal_px'], `${what} draws at 1920 × 1080: ${shown(surface)}`).toEqual(HD);
  const f = frame0(reply, what);
  return { rgba: decodePng(readNamed(out, f.final, 'png', `${what}: final`)).rgba, ids: f.ids === null ? null : readIds(out, f, `${what}: ids`) };
}

const changed = (a: Uint8Array, b: Uint8Array, k: number): boolean => Math.max(Math.abs(a[k]! - b[k]!), Math.abs(a[k + 1]! - b[k + 1]!), Math.abs(a[k + 2]! - b[k + 2]!)) > 2;

const median = (v: number[]): number => { const s = [...v].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
function settled(taken: Taken, call: number, what: string): number {
  expect(taken.bad, `${what} ran`).toBeNull();
  const reply = obj(taken.replies![call], `${what}: reply ${call}`);
  expect(reply['code'], `${what}: call ${call} was drawn, not refused: ${tilde(shown(reply))}`).toBeNull();
  const ms = (reply['gpu_ms'] as (number | null)[]).slice(-KEPT);
  expect(ms.length === KEPT && ms.every((x) => typeof x === 'number' && Number.isFinite(x)), `${what}: the last ${KEPT} frames each carry gpu_ms: ${shown(ms, 300)}`).toBe(true);
  return median(ms as number[]);
}
const added = (taken: Taken, a: number, b: number, what: string): number => Math.max(0, settled(taken, a, what) - settled(taken, b, what));

describe(`${ID} the budgets of subsurface and strands at 1080p`, () => {
  it(`${ID} the timed fixtures are what the budgets name: at 1920 × 1080 with 4× MSAA the face fills half the frame and its subsurface lobe changes it, and the head's 50,000 strands of 16 points change its frame`, () => {
    requireMetal();
    const out = dir();
    const f = fixtures(out);
    const replies = runGpu(gpu(), out, f.docs.map((doc, i) => view3dCall({ doc, assets: f.assets, frames: 1, capture: [0], targets: i === 0 ? ['final', 'ids'] : ['final'] })));
    const [faceOn, faceOff, strands, bare] = replies.map((r, i) => pictureOf(out, r, FIXTURES[i]!));
    const pixels = HD[0] * HD[1];
    const face = `${ITEM}#${FACE}`;
    const share = (faceOn!.ids!.count.get(face) ?? 0) / pixels;
    console.log(`${ID}: the face covers ${(100 * share).toFixed(1)}% of the frame`);
    expect(share, `the face (${face}) fills half of the 1080p frame: ${(100 * share).toFixed(1)}%`).toBeGreaterThanOrEqual(0.45);
    expect(share, `the face (${face}) fills half of the 1080p frame: ${(100 * share).toFixed(1)}%`).toBeLessThanOrEqual(0.55);
    let onFace = 0; let lobe = 0; let hair = 0;
    for (let p = 0; p < pixels; p++) {
      if (faceOn!.ids!.at(p % HD[0], Math.floor(p / HD[0])) === face) { onFace++; if (changed(faceOn!.rgba, faceOff!.rgba, 4 * p)) lobe++; }
      if (changed(strands!.rgba, bare!.rgba, 4 * p)) hair++;
    }
    console.log(`${ID}: subsurface changes ${lobe} of the face's ${onFace} pixels; the strands change ${hair} of ${pixels}`);
    expect(lobe / onFace, 'the subsurface lobe changes at least 5% of the face\'s pixels, so the timed frames differ by it').toBeGreaterThanOrEqual(0.05);
    expect(hair / pixels, 'the 50,000 strands change at least 1% of the frame, so the timed frames differ by them').toBeGreaterThanOrEqual(0.01);
  }, TIMEOUT);

  it(`${ID} on the reference Mac, five runs under the timed grant beside the merge base's: subsurface on the face adds under 0.8 ms of GPU and the 50,000 strands of 16 points draw in under 3 ms at 1080p with 4× MSAA, where planted subsurface_spread_64_times and strands_drawn_16_times fail them`, async () => {
    requireMetal();
    const out = dir();
    const f = fixtures(out);
    const timed = (doc: string, frames: number): JsonObject => view3dCall({ doc, assets: f.assets, frames, capture: [], timings: true });
    for (const [i, reply] of runGpu(gpu(), sub(out, 'probe'), f.docs.map((doc) => timed(doc, 2))).entries()) {
      num(framesOf(reply, FIXTURES[i]!).at(-1)?.['gpu_ms'], `${FIXTURES[i]}: its last frame's gpu_ms`);
    }
    await requireReferenceMac('the budgets');
    const base = await mergeBaseGpu();
    const calls = (k: number[]): JsonObject[] => k.map((i) => timed(f.docs[i]!, FRAMES));
    const sides: Side[] = [
      { name: 'change', bin: gpu(), out: sub(out, 'change'), calls: calls([0, 1, 2, 3]) },
      { name: 'merge base', bin: base.bin, out: sub(out, 'base'), calls: calls([0, 1, 3]) },
      { name: 'subsurface_spread_64_times', bin: gpu(), planted: 'subsurface_spread_64_times', out: sub(out, 'twin-subsurface'), calls: calls([0, 1]) },
      { name: 'strands_drawn_16_times', bin: gpu(), planted: 'strands_drawn_16_times', out: sub(out, 'twin-strands'), calls: calls([2, 3]) },
    ];
    const t = timedRounds(out, RUNS, true, sides);
    const series = (side: string, read: (taken: Taken, what: string) => number): { runs: number[]; taken: Taken[] } => {
      const taken = t.rounds.map((r) => r[side]!);
      return { runs: taken.map((x, k) => read(x, `${side}, run ${k + 1}`)), taken };
    };
    const b = await bench();
    const judged = (limit: number, s: { runs: number[]; taken: Taken[] }): JsonObject => b.judgeLimit({
      limit, runs: s.runs, fingerprint: t.fingerprint, loads: s.taken.map((x) => x.load), idle: s.taken.map((x) => x.idle), others: s.taken.map((x) => x.others),
    });
    const baseRuns = t.rounds.map((r) => {
      const x = r['merge base']!;
      return x.bad ? x.bad.slice(0, 200) : `subsurface adds ${(settled(x, 0, 'merge base') - settled(x, 1, 'merge base')).toFixed(3)} ms, the bare head ${settled(x, 2, 'merge base').toFixed(3)} ms`;
    });
    const rows: [string, JsonObject, boolean][] = [
      ['subsurface on the face adds (ms)', judged(SUBSURFACE_MS, series('change', (x, w) => added(x, 0, 1, w))), false],
      ['50,000 strands of 16 points draw in (ms)', judged(STRANDS_MS, series('change', (x, w) => added(x, 2, 3, w))), false],
      ['planted subsurface_spread_64_times: subsurface adds (ms)', judged(SUBSURFACE_MS, series('subsurface_spread_64_times', (x, w) => added(x, 0, 1, w))), true],
      ['planted strands_drawn_16_times: the strands draw in (ms)', judged(STRANDS_MS, series('strands_drawn_16_times', (x, w) => added(x, 0, 1, w))), true],
    ];
    const said = `the merge base ${base.commit.slice(0, 9)}: ${baseRuns.join('; ')}. ${rows.map(([name, v]) => `${name}: ${String(v['status'])} on ${JSON.stringify(v['runs'])} against ${String(v['limit'])}${v['reason'] ? ` (${String(v['reason'])})` : ''}`).join('. ')}`;
    console.log(`${ID}: ${tilde(said)}`);
    const over = rows.filter(([, v, twin]) => !twin && v['status'] === 'FAIL');
    if (over.length) expect.fail(`FAIL: ${over.map(([name]) => name).join(' and ')} over budget: ${tilde(said)}`);
    const caughtNot = rows.filter(([, v, twin]) => twin && v['status'] === 'PASS');
    if (caughtNot.length) expect.fail(`FAIL: the budget check passes a wrong program: ${caughtNot.map(([name]) => name).join(' and ')}: ${tilde(said)}`);
    if (rows.some(([, v, twin]) => v['status'] !== (twin ? 'FAIL' : 'PASS'))) inconclusive(tilde(said));
  }, TIMEOUT * 2);
});
