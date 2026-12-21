import { join } from 'node:path';
import { describe, it } from 'vitest';
import { failsNaming, none, useDir, type JsonObject } from '../../423/helpers.ts';
import { SAMPLES, layOut, type Laid, type Model } from '../../125/probe-redraft-b/helpers.ts';
import { readGlb, type Glb } from '../../1988/glb.ts';
import { runGpu } from '../../526-redraft-b/helpers.ts';
import { requireMetal, useBin } from '../../526/gpu/helpers.ts';
import { admitted, assetDoc, committed, rowsOf, valueOf } from '../../526/import/helpers.ts';
import { AC, FLICKS, ITEM, TIMEOUT, evaluatedOf, largestGap, probeEach, shownRow, view3d, type Evaluated, type Planted } from './helpers.ts';
import { animationSpan, meshNodes, morphedPrimitives, weightsAt } from './reference.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const MODELS = ['AnimatedMorphCube', 'MorphPrimitivesTest', 'MorphStressTest'];
const TIMES = 20;
const TOLERANCE = 1e-5;
const STILL_SPAN = 2;
const PATH = `items/${ITEM}/skinned`;
const PLAN = Array.from({ length: TIMES }, (_, k) => (k % 2 === 0 ? TIMES - k / 2 : (k + 1) / 2));
const SEEKS = PLAN.slice(1).map((to, k) => ({ after: PLAN[k]!, to }));
const fpsFor = (span: number): number => { let f = 1; while (FLICKS % f !== 0 || TIMES / f >= span) f++; return f; };

const licenseOf = (m: Model): JsonObject => (m.licenses.includes('CC-BY-4.0')
  ? { id: 'CC-BY-4.0', terms: 'https://creativecommons.org/licenses/by/4.0/legalcode', shareable: true, credit: `${m.name}: Khronos glTF Sample Assets, CC BY 4.0` }
  : { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: `${m.name}: Khronos glTF Sample Assets, CC0 1.0` });

interface Play { label: string; g: Glb; node: number; animation: string | null; fps: number; calls: [JsonObject, JsonObject] }

function playsOf(laid: Laid, out: string): Play[] {
  const g = readGlb(laid.bytes);
  const [node] = meshNodes(g);
  const names = ((g.json['animations'] ?? []) as { name: string }[]).map((a) => a.name);
  const evaluate = [PATH];
  const assets = { [laid.sha]: laid.path };
  return (names.length > 0 ? names : [null]).map((animation, k) => {
    const span = animation === null ? STILL_SPAN : animationSpan(g, animation);
    const fps = fpsFor(span);
    const doc = assetDoc(out, `${laid.model.name}-${k}`, ITEM, laid.sha, licenseOf(laid.model), [0, 0, 0], animation === null ? [] : [{ animation, span }]);
    return {
      label: `${laid.model.name} ${animation === null ? 'at its default weights' : `playing ${animation}`}`, g, node: node!, animation, fps,
      calls: [view3d({ doc, fps, from: 1, frames: TIMES, evaluate, assets }), view3d({ doc, fps, from: PLAN[0]!, frames: TIMES, evaluate, assets }, { seeks: SEEKS })],
    };
  });
}

function byFrame(reply: JsonObject, what: string): Map<number, Evaluated[]> {
  return new Map(rowsOf(reply, what).map((row) => [Number(row['frame']), evaluatedOf(valueOf(row, PATH, what), `${what}: frame ${String(row['frame'])}: ${PATH}`)]));
}

function playFailures(p: Play, played: JsonObject, sought: JsonObject): string[] {
  const playedFrames = byFrame(played, `${p.label}, played`);
  const soughtFrames = byFrame(sought, `${p.label}, reached by seeks`);
  const failures: string[] = [];
  for (let n = 1; n <= TIMES; n++) {
    const t = n / p.fps;
    const got = playedFrames.get(n);
    if (!got) { failures.push(`${p.label}: frame ${n} (t = ${t} s) is missing from the played run`); continue; }
    const want = morphedPrimitives(p.g, p.node, weightsAt(p.g, p.node, p.animation, t));
    want.forEach((w, k) => {
      const prim = got.find((e) => e.primitive === k);
      if (!prim || prim.positions.length !== w.positions.length) { failures.push(`${p.label} at t = ${t} s: primitive ${k} reports ${prim ? prim.positions.length : 'no'} vertices, not ${w.positions.length}`); return; }
      w.positions.forEach((v, i) => {
        const gap = largestGap(prim.positions[i]!, v);
        if (!(gap <= TOLERANCE)) failures.push(`${p.label} at t = ${t} s: primitive ${k} vertex ${i} is at ${shownRow(prim.positions[i]!)}, ${gap} from the f64 reference ${shownRow(v)}`);
      });
    });
    const reached = soughtFrames.get(n);
    if (!reached) { failures.push(`${p.label}: frame ${n} (t = ${t} s) is missing from the run reached by seeks`); continue; }
    const differs = got.flatMap((prim) => {
      const other = reached.find((e) => e.primitive === prim.primitive);
      const i = prim.positions.findIndex((v, j) => !other || !v.every((x, c) => Object.is(x, other.positions[j]?.[c])));
      return i < 0 ? [] : [`${p.label}: seeking to t = ${t} s puts primitive ${prim.primitive} vertex ${i} at ${other ? shownRow(other.positions[i] ?? []) : 'nowhere'}, where playing to it puts it at ${shownRow(prim.positions[i]!)}`];
    });
    failures.push(...differs);
  }
  return failures.length > 12 ? [...failures.slice(0, 12), `${p.label}: ${failures.length - 12} more readings off`] : failures;
}

function samplesFailures(plays: Play[], planted?: Planted): string[] {
  const replies = runGpu(gpu(), dir(), plays.flatMap((p) => p.calls), planted);
  return plays.flatMap((p, k) => playFailures(p, replies[2 * k]!, replies[2 * k + 1]!));
}

describe(`${AC[1]} the Khronos morph samples, fetched by hash and never committed, play their own weights`, () => {
  it(`${AC[1]} ${MODELS.join(', ')} import, and each plays its own weight animations (MorphPrimitivesTest, which has none, its default weights) with every vertex at ${TIMES} sampled times within ${TOLERANCE} of the f64 reference, and each time reached by seeks equals it played; a planted program that keeps weights between frames fails, naming AnimatedMorphCube`, async () => {
    requireMetal();
    const out = dir();
    const laid = await Promise.all(MODELS.map((name) => layOut(SAMPLES.models.find((m) => m.name === name)!, join(out, name))));
    const failures = laid.filter((l) => committed(l.bytes)).map((l) => `${l.model.name}: its file is committed to the repository`);
    const entries = probeEach(gpu(), out, laid.map((l) => ({ sha: l.sha, path: l.path })));
    laid.forEach((l, i) => failures.push(...admitted(entries[i]!, l.model.name)));
    none(failures, 'the samples are fetched by hash, never committed, and import');

    const plays = laid.flatMap((l) => playsOf(l, out));
    none(samplesFailures(plays), `the samples' vertices at ${TIMES} sampled times, played and reached by seeks, against the f64 reference`);
    failsNaming(samplesFailures(plays.filter((p) => p.label.startsWith('AnimatedMorphCube')), 'morph_weights_kept_between_frames'), ['AnimatedMorphCube'], 'morph_weights_kept_between_frames');
  }, TIMEOUT);
});
