import { describe, expect, it } from 'vitest';
import {
  AC, type Frame3, type GpuPlanted, WALL_BELOW_PX, WALL_SWEEP, WALL_WIDTH, collectionRow, failsNaming, framesOf, mergeCall, mergedOf, none, oneFrame, pxPerMetreAt, requireMetal,
  runGpu, shown, useDir, useGpu, view3dCall, wallAtDoc, wallSweepDoc, writeJson,
} from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();
const FAR = 30;
const PHASES = ['full', 'full+proxy', 'proxy'] as const;

const wallPx = (z: number): number => WALL_WIDTH * pxPerMetreAt(z);
const phaseOf = (bands: string[]): string => bands.join('+');

function rowKey(f: Frame3): string {
  return JSON.stringify(f.lod?.map((r) => r.raw) ?? null);
}

function sweepProblems(play: Frame3[], seeks: Frame3[]): string[] {
  const out: string[] = [];
  let phase = 0;
  const seen = new Set<string>();
  for (const f of play.slice(0, WALL_SWEEP.leg + 1)) {
    const r = collectionRow(f, 'wall', out);
    if (!r) continue;
    const p = phaseOf(r.bands);
    const at = PHASES.indexOf(p as (typeof PHASES)[number]);
    const z = WALL_SWEEP.values[f.frame]!;
    if (at < 0) { out.push(`frame ${f.frame}: the wall shows ${p}, not its members, a blend of members and proxy, or its proxy`); continue; }
    if (at < phase) out.push(`frame ${f.frame} at ${z.toFixed(2)} m goes back from ${PHASES[phase]} to ${p} as the wall shrinks`);
    phase = Math.max(phase, at);
    seen.add(p);
    if ((r.blend !== null) !== (p === 'full+proxy')) out.push(`frame ${f.frame}: the wall shows ${p} with blend ${shown(r.raw['blend'])}`);
    if (p === 'proxy' && wallPx(z) > WALL_BELOW_PX * 1.5) out.push(`frame ${f.frame}: the wall spans about ${wallPx(z).toFixed(0)} px but draws only its proxy, below_px ${WALL_BELOW_PX}`);
    if (p === 'full' && wallPx(z) < WALL_BELOW_PX / 1.5) out.push(`frame ${f.frame}: the wall spans about ${wallPx(z).toFixed(0)} px but still draws only its members, below_px ${WALL_BELOW_PX}`);
    if (r.stale === true) out.push(`frame ${f.frame}: the wall's proxy reads stale though no member changed`);
  }
  for (const p of PHASES) if (!seen.has(p)) out.push(`the sweep from 6 m to ${WALL_SWEEP.values[WALL_SWEEP.leg]} m never shows the wall as ${p}`);
  for (let n = 0; n < WALL_SWEEP.leg; n++) {
    const a = play[n]!; const b = play[WALL_SWEEP.last - n]!;
    if (rowKey(a) !== rowKey(b) || a.pixel_hash === null || a.pixel_hash !== b.pixel_hash) out.push(`frame ${a.frame} and frame ${b.frame} show one view but draw differently: ${rowKey(a)} ${a.pixel_hash} vs ${rowKey(b)} ${b.pixel_hash}`);
  }
  for (const s of seeks) {
    const a = play[s.frame]!;
    if (rowKey(a) !== rowKey(s) || a.pixel_hash !== s.pixel_hash) out.push(`frame ${a.frame} and a fresh process's seek to it draw differently: ${rowKey(a)} ${a.pixel_hash} vs ${rowKey(s)} ${s.pixel_hash}`);
  }
  return out;
}

function merged(out: string, lift: number, z: number, planted?: GpuPlanted): { doc: string; sha: string; path: string } {
  const doc = writeJson(out, `wall-${lift}-${z}`, wallAtDoc(z, lift));
  const [r] = runGpu(bin(), out, [mergeCall(doc, 'wall', 'wall-merge')], planted);
  return { doc, ...mergedOf(r!, out, `the merge job on the wall (lift ${lift})`) };
}

function staleProblems(out: string, planted?: GpuPlanted): string[] {
  const problems: string[] = [];
  const before = merged(out, 0, FAR, planted);
  const show = (doc: string, proxyPath: string, what: string, want: { bands: string[]; stale: boolean }): void => {
    const f = oneFrame(bin(), out, { doc, assets: { 'wall-merge': proxyPath } }, planted);
    const r = collectionRow(f, 'wall', problems);
    if (!r) return;
    if (phaseOf(r.bands) !== phaseOf(want.bands) || r.stale !== want.stale) problems.push(`${what}: the wall shows ${phaseOf(r.bands)} with stale ${String(r.stale)}, not ${phaseOf(want.bands)} with stale ${String(want.stale)}: ${shown(r.raw)}`);
  };
  show(before.doc, before.path, 'before any edit, at 30 m', { bands: ['proxy'], stale: false });
  const editedDoc = writeJson(out, 'wall-edited', wallAtDoc(FAR, 0.5));
  show(editedDoc, before.path, 'after member w2 moves, before the job reruns', { bands: ['full'], stale: true });
  const after = merged(out, 0.5, FAR, planted);
  if (after.sha === before.sha) problems.push(`the merge job's output after w2 moves is the one before it (${after.sha})`);
  show(after.doc, after.path, 'after the job reruns on the edit', { bands: ['proxy'], stale: false });
  return problems;
}

describe(`${ID} a collection proxy replaces its members by projected size and goes stale with them`, () => {
  it(`${ID} below its projected size the wall draws its merge proxy, blended by size within its margin, and one view gives one blend however it is reached`, () => {
    requireMetal();
    const out = dir();
    const first = merged(out, 0, WALL_SWEEP.values[0]!);
    const doc = writeJson(out, 'wall-sweep', wallSweepDoc());
    const call = { doc, assets: { 'wall-merge': first.path } };
    const [p] = runGpu(bin(), out, [view3dCall({ ...call, from: 0, frames: WALL_SWEEP.last + 1 })]);
    const play = framesOf(p!, 'the wall sweep');
    expect(play.map((f) => f.frame), 'the sweep reports every frame in order').toEqual(Array.from({ length: WALL_SWEEP.last + 1 }, (_, n) => n));
    const blended = play.slice(0, WALL_SWEEP.leg + 1).filter((f) => f.lod?.some((r) => r.collection === 'wall' && r.blend !== null)).map((f) => f.frame);
    const at = [...new Set([0, ...blended, WALL_SWEEP.leg])];
    const seeks = runGpu(bin(), out, at.map((k) => view3dCall({ ...call, from: k, frames: 1 }))).map((r, i) => framesOf(r, `the seek to frame ${at[i]}`)[0]!);
    none(sweepProblems(play, seeks), 'the wall over the sweep');
  }, 1_800_000);

  it(`${ID} when member w2 moves the proxy goes stale and the members draw until the merge job reruns`, () => {
    requireMetal();
    none(staleProblems(dir()), 'the proxy across an edit');
  }, 1_800_000);

  it(`${ID} the planted twin collection_proxy_ignores_member_edit keeps drawing the old proxy and fails, naming the stale proxy`, () => {
    requireMetal();
    failsNaming(staleProblems(dir(), 'collection_proxy_ignores_member_edit'), ['after member w2 moves'], '--planted collection_proxy_ignores_member_edit');
  }, 1_800_000);
});
