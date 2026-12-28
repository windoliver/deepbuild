import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  QUIET, ROOM_CLAIM, ROOM_DOC, ROOM_REVIEW, listKit, namingEveryPlant, reviewModel, reviewRoom, roomClaim, runQualified,
} from '../456-redraft-3227/helpers.ts';
import {
  KEPT_TEN, REPO, TIMEOUT, bigScene, brief, canJudge, claimId, claimOn, decided, docId, gpuGate, inconclusive, isObject, judgeLimit, load, longFilm,
  none, occludedOf, pathsOf, putEvidence, reqId, requireMetal, rowOf, run, scenarioOf, torus, torusDoc, useBuilds, useFolders, verdict,
  type JsonObject, type Load, type Row,
} from '../457/helpers.ts';

const ID = '#457.5b7ca30a';
const builds = useBuilds();
const folder = useFolders();
const [BIG_DOC, TORUS_DOC, FILM_DOC] = [docId(1), docId(2), docId(3)];
const [BIG_CLAIM, TORUS_CLAIM, FILM_CLAIM] = [claimId(1), claimId(2), claimId(3)];
const REQ = { scale: reqId(1), framing: reqId(2), audit: reqId(3), exposure: reqId(4), shading: reqId(5), paths: reqId(6) } as const;
const PARTS = 1000;
const READBACK_BYTES = 8192;
const LIMITS = { cheap: 100, audit: (500 * PARTS) / 1000, pixel: 0.2, occluded: 5, shading: 50, idView: 2, paths: 50 } as const;
type Name = keyof typeof LIMITS;
const LABEL: Record<Name, string> = {
  cheap: 'the cheap loop checks of the 1,000-part scene, ms', audit: 'the scene audit of 1,000 parts, ms', pixel: 'render.exposure, GPU ms per checked time',
  occluded: 'the occluded share of 10 kept items at 64 samples, ms per checked time', shading: 'geometry.shading of 100,000 triangles, ms',
  idView: 'the ID view added to a render-back, ms', paths: 'the camera path measures of a 60 s film, ms',
};

const timing = (row: Row, key: string): number | null => {
  const t = row.raw['timing'];
  const v = isObject(t) ? t[key] : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
};

interface Reading { values: Partial<Record<Name, number>>; failures: string[] }
function qualified(bin: string, kit: JsonObject): string {
  const evidence = folder();
  runQualified(bin, { ...scenarioOf(evidence, {}, {}, []), review_model: reviewModel([], kit) });
  return evidence;
}
function reading(bin: string, evidence: string, kit: JsonObject): Reading {
  const ring = torus(250, 200);
  const docs: Record<string, JsonObject> = { [BIG_DOC]: bigScene(), [TORUS_DOC]: torusDoc(putEvidence(evidence, ring.glb)), [FILM_DOC]: longFilm(), [ROOM_DOC]: reviewRoom() };
  const claims: JsonObject = {
    [BIG_CLAIM]: claimOn(BIG_DOC, [
      [REQ.scale, { kind: 'scene.scale' }], [REQ.framing, { kind: 'camera.framing', keep: [...KEPT_TEN] }],
      [REQ.audit, { kind: 'geometry.audit', scope: 'scene', support: { floating: ['plate'] } }], [REQ.exposure, { kind: 'render.exposure', subject: 'hero' }],
    ]),
    [TORUS_CLAIM]: claimOn(TORUS_DOC, [[REQ.shading, { kind: 'geometry.shading' }]]),
    [FILM_CLAIM]: claimOn(FILM_DOC, [[REQ.paths, { kind: 'camera.framing', keep: ['fountain'] }]]),
    ...roomClaim(),
  };
  const scenario = { ...scenarioOf(evidence, docs, claims, [verdict(BIG_CLAIM), verdict(TORUS_CLAIM), verdict(FILM_CLAIM), verdict(ROOM_CLAIM)]), review_model: reviewModel([QUIET], kit) };
  const [onBig, onTorus, onFilm, onRoom] = run(bin, scenario);
  const rows = {
    scale: rowOf(onBig!, REQ.scale, 'scene.scale on the 1,000-part scene'), framing: rowOf(onBig!, REQ.framing, 'camera.framing on the 1,000-part scene'),
    audit: rowOf(onBig!, REQ.audit, 'the scene audit of the 1,000-part scene'), exposure: rowOf(onBig!, REQ.exposure, 'render.exposure on the 1,000-part scene'),
    shading: rowOf(onTorus!, REQ.shading, 'geometry.shading on the torus'), paths: rowOf(onFilm!, REQ.paths, 'camera.framing on the 60 s film'),
    review: rowOf(onRoom!, ROOM_REVIEW, "render.review on #456's review room"),
  };
  gpuGate(rows.exposure, 'render.exposure on the 1,000-part scene');
  gpuGate(rows.review, "render.review on #456's review room");
  const failures: string[] = [];
  for (const [name, row] of Object.entries(rows)) if (name !== 'review' && !decided(row)) failures.push(`${name}: the row is ${row.result}, not decided: ${brief(row.raw, 800)}`);
  const need = (row: Row, key: string, what: string): number | null => {
    const v = timing(row, key);
    if (v === null) failures.push(`${what}: its row reports no timing.${key}: ${brief(row.raw['timing'] ?? null)}`);
    return v;
  };
  const values: Partial<Record<Name, number>> = {};
  const scale = need(rows.scale, 'check_ms', 'scene.scale');
  const framing = need(rows.framing, 'check_ms', 'camera.framing on the 1,000-part scene');
  if (scale !== null && framing !== null) values.cheap = scale + framing;
  const audit = need(rows.audit, 'check_ms', 'the scene audit');
  if (audit !== null) values.audit = audit;
  const gpu = need(rows.exposure, 'gpu_ms', 'render.exposure');
  const bytes = need(rows.exposure, 'readback_bytes', 'render.exposure');
  const times = need(rows.exposure, 'times', 'render.exposure');
  if (times !== null && !(times >= 1)) failures.push(`render.exposure reports ${times} checked times`);
  if (gpu !== null && times !== null && times >= 1) values.pixel = gpu / times;
  if (bytes !== null && times !== null && times >= 1 && !(bytes / times <= READBACK_BYTES)) failures.push(`render.exposure reads back ${bytes / times} bytes per checked time, more than a few kilobytes (${READBACK_BYTES})`);
  const occluded = occludedOf(rows.framing);
  for (const id of KEPT_TEN) if (!occluded.some((o) => o.item === id && o.share !== null)) failures.push(`camera.framing on the 1,000-part scene lists no occluded share for the kept ${id}`);
  const checked = new Set(occluded.map((o) => o.t)).size;
  const occludedMs = need(rows.framing, 'occluded_ms', 'camera.framing on the 1,000-part scene');
  if (occludedMs !== null && checked > 0) values.occluded = occludedMs / checked;
  const shading = need(rows.shading, 'check_ms', 'geometry.shading');
  if (shading !== null) values.shading = shading;
  const idView = need(rows.review, 'id_view_ms', 'render.review');
  if (idView !== null) values.idView = idView;
  if (pathsOf(rows.paths, 'clearance').length === 0) failures.push(`camera.framing on the 60 s film lists no clearance readings in its paths: ${brief(rows.paths.raw['results'] ?? null, 600)}`);
  const paths = need(rows.paths, 'paths_ms', 'camera.framing on the 60 s film');
  if (paths !== null) values.paths = paths;
  return { values, failures };
}

describe(`${ID} the loop's budgets on the reference Mac`, () => {
  it(`${ID} the cheap loop checks, the scene audit, a pixel check, the occluded share, geometry.shading, the ID view and the camera path measures each within budget on the reference Mac, five runs after warm-up`, async () => {
    requireMetal('render.exposure and the ID view');
    expect(torus(250, 200).triangles, 'the fixture: the torus has 100,000 triangles').toBe(100_000);
    const debug = builds.debug();
    const kit = namingEveryPlant(listKit(debug, folder()));
    none(reading(debug, qualified(debug, kit), kit).failures, 'every reading is taken, on the debug build');
    const lanes = (await import(join(REPO, 'scripts', 'lanes.mjs'))) as { timed: string[] };
    expect(lanes.timed, 'scripts/lanes.mjs times this file in the local preflight').toContain('tests/acceptance/457-redraft-3227/ac9-budgets.test.ts');
    const here = await canJudge();
    if (here['status'] !== 'PASS') inconclusive(`every reading is taken, but this machine can't judge a timing now: ${String(here['reason'])}`);

    const bin = builds.release();
    none(reading(bin, qualified(bin, kit), kit).failures, 'the release build\'s warm-up run');
    const runs: Partial<Record<Name, number>>[] = [];
    const loads: Load[] = [];
    for (let k = 1; k <= 5; k++) {
      const evidence = qualified(bin, kit);
      const start = load();
      const r = reading(bin, evidence, kit);
      loads.push({ start, end: load() });
      none(r.failures, `release run ${k}`);
      runs.push(r.values);
    }
    const judged: [Name, JsonObject][] = [];
    for (const name of Object.keys(LIMITS) as Name[]) judged.push([name, await judgeLimit(LIMITS[name], runs.map((r) => r[name] ?? NaN), loads)]);
    for (const [name, v] of judged) console.log(`${ID} ${LABEL[name]} (limit ${LIMITS[name]}): ${String(v['status'])} ${brief(v['runs'] ?? null)}${v['reason'] ? ` (${String(v['reason'])})` : ''}`);
    expect(judged.filter(([, v]) => v['status'] === 'FAIL').map(([n, v]) => `${LABEL[n]}: ${brief(v)}`), 'no budget fails').toEqual([]);
    const open = judged.filter(([, v]) => v['status'] !== 'PASS');
    if (open.length) inconclusive(open.map(([n, v]) => `${LABEL[n]}: ${String(v['status'])} ${String(v['reason'] ?? '')}`).join('; '));
  }, 4 * TIMEOUT);
});
