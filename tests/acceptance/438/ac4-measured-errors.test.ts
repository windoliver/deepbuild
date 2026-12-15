import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, type GpuPlanted, type JsonObject, type Simplified, failsNaming, itemRow, largestSide, material, none, num, oneFrame, pxPerMetreAt, requireMetal, rock, rockGltf,
  runGpu, sessionDoc, cameraOnZ, shown, simplifiedOf, sun, twoSidedDistance, useDir, useGpu, writeJson,
} from './helpers.ts';

const ID = AC[4];
const bin = useGpu();
const dir = useDir();
const TOOL = 'test_halves_reported_error';
const ROCK = rock(4, 0.08);
const EXTENT = largestSide(ROCK.positions);
const AGREE = [0.85, 1.35] as const;
const LOD_PX = 1;
const COARSE_AT_PX = 1.3;

interface Run { s: Simplified; reported: number[]; measured: number[] }
function halvedToolRun(out: string, auto: JsonObject, planted?: GpuPlanted): JsonObject {
  const asset = join(out, 'rock.gltf');
  writeFileSync(asset, rockGltf(ROCK));
  const [r] = runGpu(bin(), out, [{ call: 'simplify', asset, node: 0, levels: 'auto', auto, tool: TOOL }], planted);
  return r!;
}
function measuredRun(out: string, planted?: GpuPlanted): Run {
  const s = simplifiedOf(halvedToolRun(out, {}, planted), out, `the simplify job through ${TOOL}`);
  const reported = Array.isArray(s.reply['reported_errors']) ? s.reply['reported_errors'].map((e, i) => num(e, `reported_errors[${i}]`)) : [];
  const measured = s.levelIndices.map((idx, k) => (k === 0 ? 0 : twoSidedDistance(ROCK.positions, s.levelIndices[0]!, idx) / EXTENT));
  return { s, reported, measured };
}

function probeProblems(run: Run): string[] {
  const { s, reported, measured } = run;
  const out: string[] = [];
  if (s.lod_errors.length < 3) out.push(`the job made ${s.lod_errors.length} levels, fewer than 3`);
  if (reported.length !== s.lod_errors.length) out.push(`the reply keeps ${reported.length} of ${TOOL}'s reported errors for ${s.lod_errors.length} levels (reported_errors): ${shown(s.reply)}`);
  for (let k = 1; k < s.lod_errors.length; k++) {
    const ratio = s.lod_errors[k]! / measured[k]!;
    if (!(ratio >= AGREE[0] && ratio <= AGREE[1])) out.push(`level ${k}: lod_errors ${s.lod_errors[k]} is ${ratio.toFixed(3)} times its measured two-sided distance to full detail ${measured[k]!.toPrecision(4)} (fraction of the bounds), not the measure${reported[k] !== undefined ? `; the tool reported ${reported[k]}` : ''}`);
    if (reported[k] !== undefined && !(reported[k]! < 0.75 * measured[k]!)) out.push(`level ${k}: ${TOOL} reported ${reported[k]}, not about half the measured ${measured[k]!.toPrecision(4)}`);
  }
  return out;
}

function viewProblems(out: string, run: Run, planted?: GpuPlanted): string[] {
  const problems: string[] = [];
  const coarse = run.s.lod_errors.length - 1;
  const distance = (run.measured[coarse]! * EXTENT * pxPerMetreAt(1)) / COARSE_AT_PX;
  const doc = writeJson(out, 'rock-view', sessionDoc('rock-view-438', {
    cam: cameraOnZ(distance), clay: material([0.7, 0.5, 0.35], 0.6), sun: sun(3),
    rock: { kind: 'mesh.asset@1', params: { sha256: run.s.sha, node: 0 }, at: { pos: [0, 0, 0] }, material: 'clay' },
  }));
  const f = oneFrame(bin(), out, { doc, assets: { [run.s.sha]: run.s.path } }, planted);
  const row = itemRow(f, 'rock', problems);
  if (!row) return problems;
  const finer = coarse - 1;
  if (row.level !== finer) {
    problems.push(`rock draws level ${row.level} at ${distance.toFixed(2)} m, where its coarsest level ${coarse} measures ${(run.measured[coarse]! * EXTENT * pxPerMetreAt(distance)).toFixed(2)} px (over lod_px ${LOD_PX}) and level ${finer} ${(run.measured[finer]! * EXTENT * pxPerMetreAt(distance)).toFixed(2)} px: the measure calls for level ${finer}; row ${shown(row.raw)}`);
  } else if (row.triangles !== run.s.triangles[finer]) {
    problems.push(`rock draws ${row.triangles} triangles at level ${finer}, not that level's ${run.s.triangles[finer]}`);
  }
  return problems;
}

function capProblems(out: string, run: Run): string[] {
  const capped = 2;
  const maxError = 0.75 * run.measured[capped]!;
  const reply = halvedToolRun(out, { max_error: maxError });
  if (typeof reply['code'] !== 'string') return [`level ${capped}, measured ${run.measured[capped]!.toPrecision(4)} over max_error ${maxError.toPrecision(4)} with ${TOOL} reporting ${run.reported[capped]}, was not refused: ${shown(reply)}`];
  const problems: string[] = [];
  if (reply['level'] !== capped) problems.push(`the refusal names level ${shown(reply['level'])}, not level ${capped}: ${shown(reply)}`);
  const measured = typeof reply['measured'] === 'number' ? reply['measured'] : NaN;
  const reported = typeof reply['reported'] === 'number' ? reply['reported'] : NaN;
  const ratio = measured / run.measured[capped]!;
  if (!(ratio >= AGREE[0] && ratio <= AGREE[1])) problems.push(`the refusal's measured error ${shown(reply['measured'])} is not level ${capped}'s measured ${run.measured[capped]!.toPrecision(4)}: ${shown(reply)}`);
  if (!(reported < maxError)) problems.push(`the refusal's reported error ${shown(reply['reported'])} is not the tool's report under max_error ${maxError.toPrecision(4)}: ${shown(reply)}`);
  return problems;
}

describe(`${ID} lod_errors are measured, never the simplifier's own report`, () => {
  it(`${ID} through a test simplify tool that reports half each level's error, lod_errors equal the measured distances and a view at lod_px 1 draws the finer level the measure calls for`, () => {
    requireMetal();
    const out = dir();
    const run = measuredRun(out);
    none(probeProblems(run), 'lod_errors against the measured two-sided distances');
    none(viewProblems(out, run), 'the view selecting by lod_px');
  }, 1_800_000);

  it(`${ID} a level whose measured error exceeds the job's max_error is refused, naming the level and both errors`, () => {
    requireMetal();
    const out = dir();
    none(capProblems(out, measuredRun(out)), 'the level past max_error');
  }, 1_800_000);

  it(`${ID} the planted twin probe_copies_reported_errors lets the coarse level draw too near and fails, naming the item`, () => {
    requireMetal();
    const out = dir();
    const run = measuredRun(out, 'probe_copies_reported_errors');
    failsNaming([...probeProblems(run), ...viewProblems(out, run, 'probe_copies_reported_errors')], ['rock draws level'], '--planted probe_copies_reported_errors');
  }, 1_800_000);
});
