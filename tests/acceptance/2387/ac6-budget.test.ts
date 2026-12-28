import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { DOC, framesCall, framesOf, presented, putEvidence, runShow, scenario, showCall, useTemp, type JsonObject } from '../2386/helpers.ts';
import { col } from '../1653/helpers.ts';
import { REPO } from '../195/jobs/fixtures.ts';
import { built, inconclusive, show } from '../195/jobs/helpers.ts';
import { CELL, NAMES, P } from './fixtures.ts';
import { AC, TIMEOUT, packs } from './helpers.ts';

const ID = '#2387.6d481b87';
const SCRIPT = 'tests/acceptance/2387/budget-run.mjs';
const FRAMES = 60;
const PAGE: [number, number] = [176, 112];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #2387 acceptance tests.' };
const temp = useTemp();

interface Task { id: string; command: string[]; criteria?: string[] }
const cellOf = (k: number): [number, number] => [1 + (k % 10), 1 + Math.floor(k / 10)];

function film(id: string, atlas: string, index: string | null, tile: JsonObject, n: number): JsonObject {
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
  const cells = Array.from({ length: n }, (_, k) => cellOf(k));
  const set = {
    id: 'tiles', kind: 'marks@1', name: 'Tiles', order: 'a1', params: {
      mark: 'image', n, atlas: { asset: atlas, ...(index ? { index } : {}), cell: CELL, margin: [P, P], separation: [2 * P, 2 * P], padding: P }, grid: { shape: 'square', cell: CELL },
      columns: { cx: col('i32', cells.map(([cx]) => cx)), cy: col('i32', cells.map(([, cy]) => cy)), tile },
    },
  };
  const assets: Record<string, string> = index ? { tiles_atlas: atlas, tiles_index: index } : { tiles_atlas: atlas };
  return {
    format: 1, id, profile: 'film', title: `#2387 ${id}`, description: `The #2387 acceptance document ${id}.`, size: PAGE, seed: 2387, camera: 'cam',
    transport: { span: '1s', frame_rate: [60, 1] },
    items: { cam, tiles: set },
    assets: Object.fromEntries(Object.entries(assets).map(([name, sha]) => [name, { sha256: sha, license: LICENSE }])),
  } as unknown as JsonObject;
}

describe(`${AC[6]} budgets`, () => {
  it(`${AC[6]} budget tasks pack 200 tiles of 16 px with keep (1 s) and resolve 65,536 names at check (20 ms, a target); one reading of the pack here with the load, and the verdict is the reference Mac's in the local preflight against the merge base`, () => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] }).tasks.filter((t) => (t.criteria ?? []).includes(ID));
    const pack = tasks.filter((t) => show(t.command) === show(['node', SCRIPT, 'pack']));
    expect([pack.length, tasks.length - pack.length >= 1], `one budget task naming ${ID} runs node ${SCRIPT} pack, and another naming it reads a check resolving 65,536 names: ${show(tasks)}`).toEqual([1, true]);
    const load = loadavg()[0]!.toFixed(2);
    const r = spawnSync(process.execPath, [SCRIPT, 'pack'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL' });
    expect(r.status, `${SCRIPT} pack exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
    const reading = `pack with keep ${(r.stdout ?? '').trim().split('\n').pop()} (limit 1 s)`;
    console.log(`${AC[6]}: one reading here at load ${load}: ${reading}`);
    inconclusive(`the budgets are measured only on the reference Mac in the local preflight against the merge base; this reading at load ${load} (${reading}) is not that measurement, and the 65,536-name check is read there too`);
  }, TIMEOUT);

  it(`${AC[6]} a set that names an index and holds names runs no more operators and makes no more allocations in each of ${FRAMES} frames than the same set with numbers and no index`, async () => {
    const [, two] = await packs(2);
    const names = NAMES[2];
    const ev = temp();
    const atlas = putEvidence(ev, two!.atlasPng);
    const index = putEvidence(ev, two!.indexBytes);
    const numbers = film('numbers', atlas, null, col('u16', names.map((n) => two!.index.numbers[n] ?? 0)), names.length);
    const named = film('names', atlas, index, { dtype: 'str', len: names.length, data: names }, names.length);
    const D = { numbers: DOC(23871), named: DOC(23872) };
    const r = runShow(await built('deep-show'), scenario(ev, [{ doc: D.numbers, rect: [0, 0, 352, 224] }, { doc: D.named, rect: [0, 0, 352, 224] }], [
      showCall(D.numbers, numbers), framesCall(D.numbers, FRAMES), showCall(D.named, named), framesCall(D.named, FRAMES),
    ]), 'the set with numbers and the set that names an index');
    presented(r[0]!, 'the set with numbers');
    presented(r[2]!, 'the set that names an index');
    const work = (reply: JsonObject, what: string): [number, number][] => framesOf(reply, FRAMES, what).map((f) => [Number(f['ran']), Number(f['allocs'])]);
    const [plain, indexed] = [work(r[1]!, 'the set with numbers'), work(r[3]!, 'the set that names an index')];
    const more = indexed.flatMap(([ran, allocs], k) => (ran > plain[k]![0] || allocs > plain[k]![1] || !Number.isFinite(ran + allocs) ? [`frame ${k}: named ran ${ran}, allocs ${allocs}; numbers ran ${plain[k]![0]}, allocs ${plain[k]![1]}`] : []));
    expect(more.slice(0, 10), 'no frame of the set that names an index does more work than the same frame of the set with numbers').toEqual([]);
  }, TIMEOUT);
});
