import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, DARK_SKY, REPO, TIMEOUT, arr, blocked, box, expectLight, fmt, frameAt, framesOf, isObject, linearRed, look, material, matte, meshAssets,
  meshItem, obj, orthoDown, requireMetal, runWithRays, sceneDoc, shown, str, sun, useDir, useGpu, writeAsset, writeJson,
  type JsonValue, type Planted,
} from './helpers.ts';
import { gridGlb } from './meshes.ts';

const gpu = useGpu();
const dir = useDir();
const RHO = 0.8;
const SIZE: [number, number] = [500, 200];
const RAYS = SIZE[0] * SIZE[1];
const REPORT = join(REPO, 'docs', 'evidence', '475', 'duplicates.json');

function meanTransmittance(planted?: Planted): number {
  const out = dir();
  const pane = writeAsset(out, gridGlb([100, 50], [1, 1]));
  const doc = sceneDoc('pane', SIZE, {
    cam: orthoDown([0, 0, 0], 0.75, 0.5), sky: DARK_SKY, grey: matte(RHO),
    glass: material({ base_color: [0.5, 0.5, 0.5, 1], transmission: 1, roughness: 0.2, shadow: 'colored' }),
    floor: box([3, 3, 0.1], [0, 0, -0.05], { material: 'grey' }),
    pane: meshItem(pane.sha, [0, 0, 1], { material: 'glass' }),
    sun: sun(Math.PI, [0, 0, 0]),
  }, { light_policy: { rays: 'auto', effects: ['shadows'], per_sample: { shadow: 1 } }, assets: meshAssets({ pane: pane.sha }) });
  const [reply] = runWithRays(gpu(), out, [{
    call: 'view3d', doc: writeJson(out, 'pane', doc), assets: { [pane.sha]: pane.path }, look: look(), size: SIZE, class: 'export', frames: 1, capture: [0], targets: ['linear'], receipt: true,
  }], planted);
  expectLight(reply!, 'rays', 'the pane');
  const plane = linearRed(out, frameAt(framesOf(reply!, 'the pane'), 0, 'the pane'), SIZE, 'the pane');
  let sum = 0;
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) sum += plane.at(x, y) / RHO;
  return sum / RAYS;
}

describe(`${AC[9]} each candidate applied once per ray`, () => {
  it(`${AC[9]} 100,000 shadow rays through a pane of transmittance 0.5 made of 10,000 small triangles read a mean transmittance of 0.5 within 1%`, () => {
    requireMetal();
    expect(RAYS, 'one shadow ray a pixel at one sample').toBe(100_000);
    const mean = meanTransmittance();
    expect(Math.abs(mean - 0.5) <= 0.005, `the mean transmittance over 100,000 shadow rays is ${fmt(mean)}, 0.5 within 1% wanted`).toBe(true);
  }, TIMEOUT);

  it(`${AC[9]} the planted candidate loop that applies a candidate twice reads about 0.25 and fails`, () => {
    requireMetal();
    const mean = meanTransmittance('candidate_applied_twice');
    expect(mean >= 0.2 && mean <= 0.3, `the planted loop reads about 0.25: ${fmt(mean)}`).toBe(true);
    expect(Math.abs(mean - 0.5) <= 0.005, 'the check fails on the planted loop').toBe(false);
  }, TIMEOUT);

  it(`${AC[9]} the report records whether Metal on the M1 and on the M3 offers a primitive twice with the flag unset`, () => {
    if (!existsSync(REPORT)) blocked(`no report at docs/evidence/475/duplicates.json records Metal on the M1 and the M3 with the flag unset`);
    const report = obj(JSON.parse(readFileSync(REPORT, 'utf8')) as JsonValue, 'the duplicates report');
    expect(report['issue'], 'the report is #475\'s').toBe(475);
    const machines = arr(report['machines'], 'the report\'s machines').filter(isObject);
    const open: string[] = [];
    for (const chip of ['Apple M1', 'Apple M3']) {
      const m = machines.find((x) => x['chip'] === chip);
      if (!m) { open.push(`${chip}: not in the report`); continue; }
      if (m['status'] !== 'measured') { open.push(`${chip}: ${String(m['status'])}, ${String(m['reason'])}`); continue; }
      expect(typeof m['offers_twice'], `${chip}: offers_twice is true or false: ${shown(m)}`).toBe('boolean');
      expect(str(obj(m['host'], `${chip}: host`)['chip'], `${chip}: the host's chip`), `${chip}: measured on that chip`).toBe(chip);
    }
    if (open.length) blocked(`the report doesn't yet say whether Metal offers a primitive twice with the flag unset on ${open.join('; ')}`);
  }, TIMEOUT);
});
