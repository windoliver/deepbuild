import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, COLORED, HALL, HALL_LOOK, HOUSE, type JsonObject, type JsonValue, REPO, type V3, bakeAssets, bakeTimes, box, camera, coloredStage, framesOf, glassPane,
  hallDoc, hdrImage, houseDuskDoc, inconclusive, look, only, readNamed, requireMetal, runGpu, sha256, useDir, useGpu, view3dCall, writeJson, writeNamed,
} from '../448/helpers.ts';

const ID = AC[11];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '448');
const TASTE = join(REPO, 'tests', 'acceptance', '448', 'TASTE.json');
const SHOW: [number, number] = [640, 400];
const RECORDED = Array.from({ length: 11 }, (_, i) => 10 + 3 * i);
const STILLS = ['hall-glazed.png', 'colored-panes.png', 'caustic-checker.png', 'house-dusk.png'] as const;
const FRAMES = RECORDED.map((t) => `dusk-crossfade-${String(t).padStart(2, '0')}s.png`);
const NAMES = [...STILLS, ...FRAMES];

const overview = (): JsonObject => camera([1.6, 2.4, 2.6], [0, 0.4, 0], 45);
function panesDoc(): JsonObject {
  const doc = coloredStage('colored-panes-shot', 'low', {
    mat_a: glassPane([0.8, 0.4, 0.6]), pane_a: box([1, 0.01, 1], [0, 1, 0], { material: 'mat_a' }),
    mat_b: glassPane([0.6, 0.8, 0.4]), pane_b: box([1, 0.01, 1], [0.5, 1.2, 0], { material: 'mat_b' }),
  });
  (doc['items'] as Record<string, JsonObject>)['cam'] = { ...(doc['items'] as Record<string, JsonObject>)['cam'], ...overview() };
  return { ...doc, size: SHOW };
}
function checkerDoc(): JsonObject {
  const step = (op: string, args: JsonObject): JsonObject => ({ op, args });
  const doc = coloredStage('caustic-checker-shot', 'low', {
    caustic: {
      kind: 'gpu.material@1', name: 'Caustic checker',
      params: {
        origin: 'composed', about: 'The #448 screenshot: a checker shadow_filter.', inputs: {}, cost: { ns_per_px: 50 }, outputs: { shadow_filter: 'filter' },
        steps: {
          p: step('position@1', { space: 'world' }), px: step('split@1', { x: 'p', pick: 'x' }), pz: step('split@1', { x: 'p', pick: 'z' }),
          cx: step('clamp@1', { x: 'px', lo: -1000, hi: 1000 }), cz: step('clamp@1', { x: 'pz', lo: -1000, hi: 1000 }),
          sx: step('mul@1', { a: 'cx', b: 10 }), sz: step('mul@1', { a: 'cz', b: 10 }), fx: step('floor@1', { x: 'sx' }), fz: step('floor@1', { x: 'sz' }),
          cells: step('add@1', { a: 'fx', b: 'fz' }), half: step('mul@1', { a: 'cells', b: 0.5 }), odd: step('fract@1', { x: 'half' }), is_odd: step('gt@1', { a: 'odd', b: 0.25 }),
          level: step('select@1', { f: 1, t: 0.25, cond: 'is_odd' }), filter: step('compose@1', { x: 'level', y: 'level', z: 'level' }),
        },
      },
    },
    glass: glassPane([1, 1, 1], { op: 'caustic' }), pane: box([0.8, 0.01, 0.8], [0, 1, 0], { material: 'glass' }),
  });
  (doc['items'] as Record<string, JsonObject>)['cam'] = { ...(doc['items'] as Record<string, JsonObject>)['cam'], ...overview() };
  return { ...doc, size: SHOW };
}
const dawn = (u: number, v: number): V3 => [1.6 - v, 1.3 - 0.6 * v, 0.9 + 0.3 * Math.sin(Math.PI * u)];
const dusk = (u: number, v: number): V3 => [0.25 + 0.5 * (1 - v), 0.08 + 0.1 * (1 - v), 0.2 + 0.25 * v + 0.05 * Math.cos(2 * Math.PI * u)];

describe(`${ID} the screenshots, the dusk recording and the one taste call on them`, () => {
  it(`${ID} the run writes the glazed hall, the colored panes, the caustic checker, the house at dusk and a recording of the dusk crossfading two HDRs from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const a = writeNamed(out, hdrImage(256, 128, dawn), 'hdr'); const b = writeNamed(out, hdrImage(256, 128, dusk), 'hdr');
    const house = writeJson(out, 'house', houseDuskDoc());
    const crossfade = writeJson(out, 'crossfade', {
      ...houseDuskDoc({ id: 'house-dusk-crossfade', environment: { from: a.sha, mix: { to: b.sha, by: 0 } } }),
      channels: { ...(houseDuskDoc()['channels'] as JsonObject), fade: { target: 'items/sky/params/environment/mix/by', type: 'f32', keys: { k0: { t: '10s', value: 0, interp: 'linear' }, k1: { t: '40s', value: 1, interp: 'linear' } } } },
    });
    const houseBakes = bakeTimes(bin(), out, house, 'bounce', 2);
    const fadeBakes = bakeTimes(bin(), out, crossfade, 'bounce', 2);
    const bakesOf = (list: typeof houseBakes): Record<string, { inputs: string; grid: string }[]> => ({ 'bake.dusk': list.map((x) => ({ inputs: x.inputs, grid: x.grid })) });
    const replies = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'hall', hallDoc('glass')), look: HALL_LOOK, size: HALL.size, targets: ['final'] }),
      view3dCall({ doc: writeJson(out, 'panes', panesDoc()), look: look('filmic', 12), size: SHOW, targets: ['final'] }),
      view3dCall({ doc: writeJson(out, 'checker', checkerDoc()), look: look('filmic', 12), size: SHOW, targets: ['final'] }),
      view3dCall({ doc: house, look: HOUSE.look, size: HOUSE.size, fps: HOUSE.fps, from: 30, frames: 1, capture: [30], targets: ['final'], assets: bakeAssets(houseBakes), bakes: bakesOf(houseBakes) }),
      view3dCall({ doc: crossfade, look: HOUSE.look, size: HOUSE.size, fps: HOUSE.fps, from: 10, frames: 31, capture: RECORDED, targets: ['final'], assets: { ...bakeAssets(fadeBakes), [a.sha]: a.path, [b.sha]: b.path }, bakes: bakesOf(fadeBakes) }),
    ]);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, hash: string | null): void => { const bytes = readNamed(out, hash, 'png', name); writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    STILLS.forEach((name, i) => keep(name, only(replies[i]!, name).final));
    const recording = framesOf(replies[4]!, 'the dusk crossfade');
    RECORDED.forEach((t, i) => keep(FRAMES[i]!, recording.find((f) => f.frame === t)?.final ?? null));
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '448', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots and the recording's frames written from this run's pixels (colored panes at ${COLORED.sunLux} lx):\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/448/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(448);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#448.b21c12c5');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names every screenshot and recorded frame').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, 3_600_000);
});
