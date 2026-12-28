import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chunkOf, parentOf } from './formula.ts';
import { ITEM, SLOW, chunkRow, failsNaming, frameAt, framesOf, hashOf, none, reading, requireMetal, runGpu, shown, useBin, useFolder, viewCall, type ChunkRow, type GpuPlant, type JsonObject } from './helpers.ts';
import { FLYOVER, MIB, flyover, secondsAt, useBuilt } from './terrain.ts';
import { stored } from './trees.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const land = useBuilt('heightmap');
const TIGHT = 64 * MIB;
const ROOMY = 512 * MIB;

interface Settled { hash: string; row: ChunkRow }
interface Live { settled: Map<number, Settled>; settling: number }
const flown = new Map<string, Live>();
function live(bytes: number, planted?: GpuPlant): Live {
  const key = `${bytes} ${planted ?? ''}`;
  if (!flown.has(key)) flown.set(key, fly(bytes, planted));
  return flown.get(key)!;
}
function fly(bytes: number, planted?: GpuPlant): Live {
  const { w, tree } = land();
  const out = folder();
  const call = viewCall(out, { doc: flyover(tree.tree, tree.sha, bytes), store: w.store, cls: 'live', frames: FLYOVER.frames, fps: FLYOVER.fps, capture: FLYOVER.sampled, more: { settle: FLYOVER.sampled } });
  const [reply] = runGpu(gpu(), out, [call], planted);
  const what = `the live flyover at ${bytes / MIB} MB`;
  const frames = framesOf(reply!, what);
  expect(frames.length, `${what} answers its ${FLYOVER.frames} frames`).toBe(FLYOVER.frames);
  const settled = new Map<number, Settled>();
  let settling = frames.filter((f) => f['settling'] === true).length;
  for (const n of FLYOVER.sampled) {
    const frame = frameAt(frames, n, what);
    settling += reading(frame, 'settle_draws', `${what} at ${secondsAt(n)}`);
    settled.set(n, { hash: hashOf(frame, `${what} at ${secondsAt(n)}`), row: chunkRow(frame, ITEM, `${what} at ${secondsAt(n)}`) });
  }
  return { settled, settling };
}
function settledFailures(run: Live, against: Map<number, string>, what: string): string[] {
  return FLYOVER.sampled.flatMap((n) => {
    const { hash, row } = run.settled.get(n)!;
    const undrawn = row.selected.filter((id) => !row.drawn.includes(id));
    const extra = row.drawn.filter((id) => !row.selected.includes(id));
    if (hash === against.get(n) && undrawn.length === 0 && extra.length === 0) return [];
    const chunks = [...undrawn.map((id) => `chunk ${id} is selected and not drawn`), ...extra.map((id) => `chunk ${id} is drawn and not selected`)];
    return [`at ${secondsAt(n)} ${what}'s settled frame ${hash === against.get(n) ? 'has the same pixels' : `hashes to ${hash}, not ${String(against.get(n))}`}; ${chunks.length ? chunks.join('; ') : `chunk rows agree (selected ${row.selected.join(', ')})`}`];
  });
}
function exported(planted?: GpuPlant, frames: number[] = FLYOVER.sampled, out = folder()): JsonObject[] {
  const { w, tree } = land();
  const doc = flyover(tree.tree, tree.sha, ROOMY);
  return runGpu(gpu(), out, frames.map((n) => viewCall(out, { doc, store: w.store, cls: 'export', from: n, frames: 1, fps: FLYOVER.fps, capture: 'every' })), planted);
}

describe('#199.b9188dbb residency changes only settling', () => {
  it('#199.b9188dbb the flyover at 64 MB and at 512 MB gives equal pixel hashes at ten sampled times once settled, each settled frame draws its selection, and the 64 MB run reports settling for longer', () => {
    requireMetal();
    const [tight, roomy] = [live(TIGHT), live(ROOMY)];
    const want = new Map(FLYOVER.sampled.map((n) => [n, roomy.settled.get(n)!.hash]));
    console.log(`#199.b9188dbb settled hashes ${shown(FLYOVER.sampled.map((n) => [n, tight.settled.get(n)!.hash, want.get(n)!]), 4000)}; frames settling: ${tight.settling} at 64 MB, ${roomy.settling} at 512 MB`);
    none([...settledFailures(tight, want, 'the 64 MB run'), ...settledFailures(roomy, want, 'the 512 MB run')], 'the settled frames of the two residency runs');
    expect(new Set(want.values()).size, 'the ten sampled times show ten different frames').toBe(FLYOVER.sampled.length);
    expect(tight.settling, `frames reporting settling at 64 MB against ${roomy.settling} at 512 MB`).toBeGreaterThan(roomy.settling);
  }, SLOW);

  it('#199.b9188dbb the planted residency that lets a settled frame draw a resident ancestor when the budget is tight fails, naming the time and the chunk', () => {
    requireMetal();
    const roomy = live(ROOMY);
    const want = new Map(FLYOVER.sampled.map((n) => [n, roomy.settled.get(n)!.hash]));
    const failures = settledFailures(live(TIGHT, 'chunks_settled_draws_ancestor'), want, 'the planted 64 MB run');
    failsNaming(failures, ' s (frame ', 'the planted residency');
    failsNaming(failures, 'chunk ', 'the planted residency');
  }, SLOW);
});

describe('#199.1ed3aca0 canonical renders wait', () => {
  it('#199.1ed3aca0 an export of the flyover equals its settled live frames by pixel hash at the ten sampled times', () => {
    requireMetal();
    const settled = live(TIGHT).settled;
    const replies = exported();
    const failures = FLYOVER.sampled.flatMap((n, k) => {
      const what = `the export at ${secondsAt(n)}`;
      const frame = frameAt(framesOf(replies[k]!, what), n, what);
      const row = chunkRow(frame, ITEM, what);
      return [
        ...(hashOf(frame, what) === settled.get(n)!.hash ? [] : [`${what} hashes to ${hashOf(frame, what)}, the settled live frame to ${settled.get(n)!.hash}`]),
        ...(frame['settling'] === true ? [`${what} reports settling`] : []),
        ...(JSON.stringify(row.drawn) === JSON.stringify(row.selected) ? [] : [`${what} draws ${row.drawn.join(', ')} where it selects ${row.selected.join(', ')}`]),
      ];
    });
    none(failures, 'the export against the settled live frames');
  }, SLOW);

  it('#199.1ed3aca0 with one selected payload deleted from the store the export is BLOCKED with chunk_missing naming that chunk and writes no frame, and the planted export that draws the chunk\'s parent instead fails, naming the chunk', () => {
    requireMetal();
    const { w, tree } = land();
    const n = FLYOVER.sampled[4]!;
    const [whole] = exported(undefined, [n]);
    const selected = chunkRow(frameAt(framesOf(whole!, 'the whole export'), n, 'the whole export'), ITEM, 'the whole export').selected;
    const chunk = selected.map((id) => chunkOf(tree.tree, id)!).find((c) => c.payload !== null && parentOf(tree.tree, c.id) !== undefined);
    if (!chunk) return expect.fail(`no selected chunk at ${secondsAt(n)} has a payload and a parent: ${selected.join(', ')}`);
    const file = stored(w.store, chunk.payload!);
    const bytes = readFileSync(file);
    const [honest, planted] = [mkdtempSync(join(folder(), 'missing-')), mkdtempSync(join(folder(), 'planted-'))];
    rmSync(file);
    try {
      const [reply] = exported(undefined, [n], honest);
      expect({ code: reply!['code'] ?? null, chunk: reply!['chunk'] ?? null, status: reply!['status'] ?? null }, `the export without chunk ${chunk.id}'s payload: ${shown(reply)}`).toEqual({ code: 'chunk_missing', chunk: chunk.id, status: 'BLOCKED' });
      expect(reply!['frames'] ?? [], 'the frames the BLOCKED export answers').toEqual([]);
      expect(readdirSync(honest).filter((name) => name.endsWith('.png')), 'the frames the BLOCKED export wrote').toEqual([]);

      const [drew] = exported('chunks_export_draws_parent', [n], planted);
      const failures = drew!['code'] === 'chunk_missing' && drew!['chunk'] === chunk.id ? [] : [`chunk ${chunk.id}'s payload is missing from the store and the export answered ${shown(drew, 300)} instead of chunk_missing`];
      failsNaming(failures, `chunk ${chunk.id}`, 'the planted export');
      const row = chunkRow(frameAt(framesOf(drew!, 'the planted export'), n, 'the planted export'), ITEM, 'the planted export');
      expect(row.drawn, `the planted export draws chunk ${chunk.id}'s parent in its place`).toContain(parentOf(tree.tree, chunk.id)!.id);
      expect(row.drawn).not.toContain(chunk.id);
    } finally { if (!existsSync(file)) writeFileSync(file, bytes); }
  }, SLOW);
});
