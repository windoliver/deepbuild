import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, done, failsNaming, none, play, useBrowsers, useShow, useTemp, type JsonObject, type Probe } from '../172/helpers.ts';
import { exportPiece, moduleSetOf } from '../1490/helpers.ts';
import { logicBin, prebuild } from '../923/helpers.ts';
import {
  AC, FULL_PICKER, FULL_SET, GAME3D, HOURS, OVAL_IDS, OVAL_STEPS, STEP_CONSTANT, appSteps, buildSets, buildShowIn, logicOf, ovalDoc, ovalTrack,
  scratchCheckout, stepHashFailures, stepsOf, swapOnce, useScratch, walker, worldOf, type AppSteps,
} from './helpers.ts';

prebuild(() => { logicBin(); });
const shows = useShow([FULL]);
const temp = useTemp();
const browsers = useBrowsers();
useScratch();

interface Piece { name: string; document: JsonObject; track: JsonObject[]; evidence: string; ids: { world: string; logic: string }; steps: number }
const ovalPiece = (): Piece => { const evidence = temp(); return { name: 'the oval', document: ovalDoc(evidence), track: ovalTrack(), evidence, ids: OVAL_IDS, steps: OVAL_STEPS }; };
const walkerPiece = (): Piece => {
  const evidence = temp();
  const w = walker(evidence);
  return { name: 'the walker', document: w.document, track: w.track, evidence, ids: { world: worldOf(w.document), logic: logicOf(w.document) }, steps: stepsOf(w.track) };
};

async function probedEveryStep(bin: string, piece: Piece, set: string, planted?: string): Promise<Map<number, Probe>> {
  const e = exportPiece(bin, piece.evidence, piece.document, join(temp(), 'bundle'), `${piece.name} in ${set}`, { track: piece.track, ...(planted ? { planted } : {}) });
  expect(moduleSetOf(e.receipt), `${piece.name}'s receipt names ${set}`).toBe(set);
  const p = browsers(await play(e.out));
  await p.tab.mustBeReady(`${piece.name} in ${set}`);
  const at = new Map<number, Probe>();
  for (let k = 0; k <= piece.steps; k++) at.set(k, await p.tab.seekStep(k, `${piece.name} in ${set}, step ${k}`));
  await done(p);
  return at;
}

function againstApp(where: string, probes: Map<number, Probe>, piece: Piece, app: AppSteps): string[] {
  return [...probes.keys()].sort((a, b) => a - b).flatMap((k) => stepHashFailures(where, probes.get(k)!, k, piece.ids, app));
}

describe(`${AC[4]} game3d steps as full and the app do`, () => {
  for (const make of [ovalPiece, walkerPiece]) {
    it(`${AC[4]} ${make === ovalPiece ? 'the oval' : 'the walker'} played in ${GAME3D} and in ${FULL_SET} gives equal step hashes through probe() at every step of its track, both equal to the app's`, async () => {
      const piece = make();
      const app = appSteps(shows(FULL), piece.evidence, piece.document, piece.ids, piece.track, piece.steps, piece.name);
      const small = await probedEveryStep(shows(FULL), piece, GAME3D);
      const big = await probedEveryStep(shows(FULL), piece, FULL_SET, FULL_PICKER);
      none(againstApp(`${piece.name} in ${GAME3D}`, small, piece, app), `${piece.name} in ${GAME3D} against the app`);
      none(againstApp(`${piece.name} in ${FULL_SET}`, big, piece, app), `${piece.name} in ${FULL_SET} against the app`);
      const between = [...small.keys()].filter((k) => JSON.stringify(small.get(k)!.step_hash) !== JSON.stringify(big.get(k)!.step_hash)).map((k) => `step ${k}: ${GAME3D} and ${FULL_SET} differ`);
      none(between, `${piece.name}'s step hashes in ${GAME3D} and in ${FULL_SET}`);
    }, TIMEOUT);
  }

  it(`${AC[4]} a ${GAME3D} built from a core with one constant of the vehicle step changed fails on the oval, naming the first step whose hash differs`, async () => {
    const scratch = scratchCheckout('changed-step', 1);
    swapOnce(scratch.root, STEP_CONSTANT.file, STEP_CONSTANT.from, STEP_CONSTANT.to);
    buildSets(scratch, 'the changed-step checkout');
    const planted = buildShowIn(scratch, 'the changed-step checkout');
    const piece = ovalPiece();
    const app = appSteps(shows(FULL), piece.evidence, piece.document, piece.ids, piece.track, piece.steps, piece.name);
    const probes = await probedEveryStep(planted, piece, GAME3D);
    const failures = againstApp(`the oval in the planted ${GAME3D}`, probes, piece, app);
    const first = [...probes.keys()].sort((a, b) => a - b).find((k) => stepHashFailures('', probes.get(k)!, k, piece.ids, app).length > 0);
    expect(first, `the planted ${GAME3D}'s step hashes differ from the app's at some step`).toBeDefined();
    failsNaming(failures.slice(0, 1), `step ${first}:`, `the planted ${GAME3D}, its first failure`);
  }, 8 * HOURS);
});
