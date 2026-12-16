import { describe, it } from 'vitest';
import {
  AC1, TIMEOUT, failsNaming, frameAt, framesOf, inkLook, inkPassReads, none, onlySeamGone, readPng, requireGpu, run, sceneDoc,
  seamProblems, useBins, useDir, view3d, writeJson, type Image, type Planted, type Seam,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const AT = 20;
const EDGES = { role: 'ink', width: 1, angle: 30 };

function seeked(planted?: Planted, edges = EDGES): { image: Image; reads: string[] } {
  requireGpu();
  const d = dir();
  const doc = writeJson(d, 'seams.json', sceneDoc());
  const [reply] = run(bins.bin('deep-gpu'), d, [view3d({ doc, look: inkLook('inked', edges), from: AT, frames: 1, capture: [AT] })], planted);
  const frame = frameAt(framesOf(reply!, 'the seams seeked'), AT, 'the seams seeked');
  return { image: readPng(d, frame.final, `the seams at frame ${AT}`), reads: inkPassReads(reply!) };
}

function seekAgainstPlay(planted?: Planted): string[] {
  requireGpu();
  const d = dir();
  const doc = writeJson(d, 'moving.json', sceneDoc({ mover: true }));
  const look = inkLook('inked', EDGES);
  const [played, seek] = run(bins.bin('deep-gpu'), d, [
    view3d({ doc, look, from: 0, frames: AT + 1, capture: [AT] }),
    view3d({ doc, look, from: AT, frames: 1, capture: [AT] }),
  ], planted);
  const p = frameAt(framesOf(played!, 'the moving scene played'), AT, 'the moving scene played');
  const s = frameAt(framesOf(seek!, 'the moving scene seeked'), AT, 'the moving scene seeked');
  return [
    ...seamProblems(readPng(d, s.final, `the moving scene seeked to frame ${AT}`)),
    ...(p.pixelHash === s.pixelHash ? [] : [`frame ${AT} played from 0 hashes ${p.pixelHash}, seeked to ${s.pixelHash}: its lines aren't the same on seek and play`]),
  ];
}

describe(`${AC1} ink edges from the depth, normal and object-ID targets`, () => {
  it(`${AC1} a look's ink.edges@1 pass reads depth, normal and IDs and draws the fold, the ID seam and the depth step, never the flat patch, and a fold under the set angle draws none`, () => {
    const inked = seeked();
    none([...inked.reads, ...seamProblems(inked.image)], 'the three seams under angle 30');
    onlySeamGone(seamProblems(seeked(undefined, { ...EDGES, angle: 70 }).image), 'fold', 'the 50° fold under angle 70');
  }, TIMEOUT);

  it(`${AC1} a moving scene's frame draws the same lines played from frame 0 as seeked to`, () => {
    none(seekAgainstPlay(), 'frame 20 played and seeked');
  }, TIMEOUT);

  it.each([
    ['ink_ignores_depth', 'depth'],
    ['ink_ignores_normal', 'fold'],
    ['ink_ignores_ids', 'id'],
  ] as [Planted, Seam][])(`${AC1} (planted) %s loses exactly the %s seam`, (planted, seam) => {
    onlySeamGone(seamProblems(seeked(planted).image), seam, `the planted ${planted}`);
  }, TIMEOUT);

  it(`${AC1} (planted) ink_reads_previous_frame draws a played frame's lines unlike its seek, and fails naming it`, () => {
    failsNaming(seekAgainstPlay('ink_reads_previous_frame'), ['the same on seek and play'], 'the planted ink_reads_previous_frame');
  }, TIMEOUT);
});
