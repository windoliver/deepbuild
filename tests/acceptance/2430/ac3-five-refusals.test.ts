import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import {
  AC, STILL_SIZE, TIMEOUT, blob, canvasFrame, deliversClips, encodeClip, failsNaming, job, motionArgs, newEvidence, evidenceFiles, none, openWorld, pngOf,
  pngSize, show, statusOf, still, type Pose,
} from './helpers.ts';

interface Refusal { what: string; code: string; frame: number; loop: boolean; poses: Pose[] }

const twelve = (pose: (i: number) => Pose): Pose[] => Array.from({ length: 12 }, (_, i) => pose(i));
const CLIPS: Refusal[] = [
  { what: 'a figure that grows to 1.5 times its area', code: 'clip.area', frame: 8, loop: false, poses: [1, 1, 1, 1, 1, 1, 1.1, 1.2, 1.5, 1.5, 1.5, 1.5].map((grow) => ({ grow })) },
  { what: 'a hand that touches the border', code: 'clip.edge', frame: 7, loop: false, poses: twelve((i) => (i < 6 ? {} : { arm: i === 6 ? 150 : 0 })) },
  { what: 'a second object that appears', code: 'clip.extra', frame: 6, loop: false, poses: twelve((i) => ({ ball: i >= 6 })) },
  { what: 'a first frame in another style', code: 'clip.first_frame', frame: 0, loop: false, poses: twelve(() => ({ paint: blob })) },
  { what: 'a loop that ends in another pose', code: 'clip.end', frame: 11, loop: true, poses: [0, 0, 0, 0, 0, 0, 0, 0, 30, 60, 90, 90].map((turn) => ({ turn })) },
];

async function refusalProblems(plant?: string): Promise<string[]> {
  const clips = CLIPS.map((c) => encodeClip(c.poses.map((p) => canvasFrame(p))));
  const w = await openWorld(plant ? { plant } : {});
  const promptOf = (c: Refusal): string => `the wanderer, in a clip of ${c.what}`;
  deliversClips(w, Object.fromEntries(CLIPS.map((c, i) => [promptOf(c), clips[i]!])));
  const reference = pngOf(still());
  const problems: string[] = [];
  for (const c of CLIPS) {
    const before = evidenceFiles(w);
    const r = await job(w, motionArgs(w, promptOf(c), reference, STILL_SIZE, { action: c.what, loop: c.loop, duration: 0.5 }));
    const reason = String(r.value.reason ?? '');
    const code = c.code.replace('.', '\\.');
    if (statusOf(r) !== 'refused' || !new RegExp(`^${code}: frame ${c.frame}\\b`).test(reason)) {
      problems.push(`the clip of ${c.what} isn't refused with ${c.code} naming frame ${c.frame}: ${statusOf(r)} ${show(r.value.check ?? null)} ${(reason || r.text).slice(0, 800)}`);
    }
    if (Object.keys(r.value.outputs ?? {}).length) problems.push(`the refused clip of ${c.what} answers outputs ${show(r.value.outputs, 600)}`);
    const frames = newEvidence(w, before).filter((p) => show(pngSize(readFileSync(p))) === show(STILL_SIZE));
    if (frames.length) problems.push(`the clip of ${c.what} stored ${frames.length} flipbook frames of 740 × 640 in the evidence store`);
  }
  return problems;
}

describe(`${AC[3]} five recorded clips that each fail one reading are refused naming its code and the first frame, and store no flipbook`, () => {
  it(`${AC[3]} growing to 1.5 times the area is refused clip.area at frame 8, a hand at the border clip.edge at frame 7, a second object clip.extra at frame 6, a first frame in another style clip.first_frame at frame 0, and a loop ending in another pose clip.end at frame 11, none storing a frame`, async () => {
    none(await refusalProblems(), 'the five failing clips');
  }, TIMEOUT);

  it(`${AC[3]} planted clip-readings-skipped, where no reading refuses, takes the failing clips and the criterion catches it`, async () => {
    failsNaming(await refusalProblems('clip-readings-skipped'), /isn't refused with clip\.\w+ naming frame \d+/, 'the five failing clips under clip-readings-skipped');
  }, TIMEOUT);
});
