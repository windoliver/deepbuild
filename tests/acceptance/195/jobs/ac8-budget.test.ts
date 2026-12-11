// AC8 #195.d0a5fda4: Budgets, on the reference Mac in the local preflight, compared with the merge base: packing 200
// tiles of 16 px takes under 1 s, 47 transitions for three pairs under 2 s, each pixel check under 50 ms per sheet, and
// a piece that draws a packed atlas gains no work per frame over one drawn from loose tiles.
// The timings are the budget window's: one reading here, with the load, and INCONCLUSIVE. The work per frame is a
// count, read on any machine through `deep-show run`'s `frames`. README: The budget.
import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../../scripts/budget-tasks.mjs';
import { DOC, framesCall, framesOf, presented, putEvidence, runShow, scenario, showCall, useTemp, type JsonObject } from '../../2386/helpers.ts';
import { col } from '../../1653/helpers.ts';
import { REPO, SPRITE_NAMES, atlasJob, spritePng } from './fixtures.ts';
import { AC, TIMEOUT, built, inconclusive, run, show } from './helpers.ts';

const ID = '#195.d0a5fda4';
const SCRIPT = 'tests/acceptance/195/jobs/budget-run.mjs';
const MODES = ['pack', 'transitions', 'checks'] as const;
const LIMITS = { pack: '1 s', transitions: '2 s', checks: '50 ms each' };
const FRAMES = 60;
const PAGE: [number, number] = [144, 96];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #195 acceptance tests.' };
const temp = useTemp();

interface Task { id: string; command: string[]; criteria?: string[] }
const cellOf = (k: number): [number, number] => [1 + (k % 8), 1 + Math.floor(k / 8)];

function film(id: string, items: Record<string, unknown>[], assets: Record<string, string>): JsonObject {
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
  return {
    format: 1, id, profile: 'film', title: `#195 ${id}`, description: `The #195 acceptance document ${id}.`, size: PAGE, seed: 195, camera: 'cam',
    transport: { span: '1s', frame_rate: [60, 1] },
    items: Object.fromEntries([cam, ...items].map((i) => [String(i['id']), i])),
    assets: Object.fromEntries(Object.entries(assets).map(([name, sha]) => [name, { sha256: sha, license: LICENSE }])),
  } as unknown as JsonObject;
}

describe(`${AC[8]} budgets`, () => {
  it(`${AC[8]} budget tasks pack 200 tiles of 16 px (1 s), make 47 transitions for three pairs (2 s) and run each pixel check on one sheet (50 ms); one reading of each here with the load, and the verdict is the reference Mac's in the local preflight`, () => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] }).tasks.filter((t) => (t.criteria ?? []).includes(ID));
    expect(MODES.map((m) => tasks.filter((t) => show(t.command) === show(['node', SCRIPT, m])).length), `one budget task naming ${ID} runs node ${SCRIPT} <mode> for each of ${MODES.join(', ')}: ${show(tasks)}`).toEqual([1, 1, 1]);
    const load = loadavg()[0]!.toFixed(2);
    const readings = MODES.map((m) => {
      const r = spawnSync(process.execPath, [SCRIPT, m], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL' });
      expect(r.status, `${SCRIPT} ${m} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
      return `${m} ${(r.stdout ?? '').trim().split('\n').pop()} (limit ${LIMITS[m]})`;
    });
    console.log(`${AC[8]}: one reading here at load ${load}: ${readings.join('; ')}`);
    inconclusive(`the budgets are measured only on the reference Mac in the local preflight against the merge base; this reading at load ${load} (${readings.join('; ')}) is not that measurement`);
  }, TIMEOUT);

  it(`${AC[8]} a piece that draws 40 tiles from the packed atlas runs no more operators and makes no more allocations in each of ${FRAMES} frames than one that draws the same tiles as loose images`, async () => {
    const pngs = SPRITE_NAMES.map((_, k) => spritePng(k));
    const packed = await run('atlas.pack', atlasJob(SPRITE_NAMES, pngs, [16, 16], 512));
    const index = JSON.parse(packed.outputs['index']!.toString('utf8')) as Record<string, number>;
    const ev = temp();
    const atlas = putEvidence(ev, packed.outputs['atlas']!);
    const loose = pngs.map((p) => putEvidence(ev, p));
    const cells = SPRITE_NAMES.map((_, k) => cellOf(k));
    const atlasDoc = film('packed', [{
      id: 'tiles', kind: 'marks@1', name: 'Tiles', order: 'a1', params: {
        mark: 'image', n: SPRITE_NAMES.length, atlas: { asset: atlas, cell: [16, 16], margin: [1, 1], separation: [2, 2], padding: 1 }, grid: { shape: 'square', cell: [16, 16] },
        columns: { cx: col('i32', cells.map(([cx]) => cx)), cy: col('i32', cells.map(([, cy]) => cy)), tile: col('u16', SPRITE_NAMES.map((n) => index[n]!)) },
      },
    }], { tiles_atlas: atlas });
    const looseDoc = film('loose', SPRITE_NAMES.map((n, k) => ({
      id: `t_${n}`, kind: 'image@1', name: n, order: `a1${String(k).padStart(3, '0')}`,
      params: { asset: loose[k]!, box: [cells[k]![0] * 16 - 8, cells[k]![1] * 16 - 8, 16, 16], fit: 'fill', sampling: 'nearest', alt: `The fixture sprite ${n}.` },
    })), Object.fromEntries(SPRITE_NAMES.map((n, k) => [`sprite_${n}`, loose[k]!])));
    const D = { packed: DOC(1951), loose: DOC(1952) };
    const r = runShow(await built('deep-show'), scenario(ev, [{ doc: D.packed, rect: [0, 0, 288, 192] }, { doc: D.loose, rect: [0, 0, 288, 192] }], [
      showCall(D.packed, atlasDoc), framesCall(D.packed, FRAMES), showCall(D.loose, looseDoc), framesCall(D.loose, FRAMES),
    ]), 'the packed and the loose pieces');
    presented(r[0]!, 'the piece drawn from the packed atlas');
    presented(r[2]!, 'the piece drawn from loose tiles');
    const work = (reply: JsonObject, what: string): [number, number][] => framesOf(reply, FRAMES, what).map((f) => [Number(f['ran']), Number(f['allocs'])]);
    const [p, l] = [work(r[1]!, 'the packed piece'), work(r[3]!, 'the loose piece')];
    const more = p.flatMap(([ran, allocs], k) => (ran > l[k]![0] || allocs > l[k]![1] || !Number.isFinite(ran + allocs) ? [`frame ${k}: packed ran ${ran}, allocs ${allocs}; loose ran ${l[k]![0]}, allocs ${l[k]![1]}`] : []));
    expect(more.slice(0, 10), 'no frame of the packed piece does more work than the same frame of the loose one').toEqual([]);
  }, TIMEOUT);
});
