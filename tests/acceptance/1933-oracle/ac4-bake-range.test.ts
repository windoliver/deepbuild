import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import { shown } from '../435/import/helpers.ts';
import {
  AC, KEYS, RATE, SPAN_S, animationNamed, characterDoc, exportDoc, exportedBytes, jointsClip, nodesOf, readGlb, tracksOf, type Exported, type Glb, type Planted,
} from '../1933/helpers.ts';

const show = useBuild();
const folder = useFolders();
const PLACES = 5e-7;

const exportBoth = (planted?: Planted) => {
  const store = folder();
  return exportDoc(show(), store, characterDoc(store, true), { clips: { act: jointsClip('hold', false), cycle: jointsClip('hold', true) } }, planted);
};

function everyCurveFailures(g: Glb, clip: string, count: number, last: number, absent: number | null): string[] {
  const animation = animationNamed(g, clip);
  const failures: string[] = [];
  let curves = 0;
  nodesOf(g).forEach((n, node) => {
    for (const [path, track] of Object.entries(tracksOf(g, animation, node))) {
      curves++;
      const what = `${clip}: ${String(n['name'])}'s ${path}`;
      if (track.input.length !== count) failures.push(`${what} holds ${track.input.length} keys, not ${count}`);
      if (!(Math.abs(track.input[track.input.length - 1]! - last) < PLACES)) failures.push(`${what}'s last key is at ${track.input[track.input.length - 1]} s, not ${last} s`);
      if (absent !== null && track.input.some((t) => Math.abs(t - absent) < PLACES)) failures.push(`${what} holds a key at ${absent} s`);
    }
  });
  if (curves === 0) failures.push(`${clip} holds no curve`);
  return failures;
}
const actFailures = (g: Glb): string[] => everyCurveFailures(g, 'act', KEYS, SPAN_S, null);
const cycleFailures = (g: Glb): string[] => everyCurveFailures(g, 'cycle', KEYS - 1, (KEYS - 2) / RATE, SPAN_S);

function rejectedFailures(e: Exported): string[] {
  if (e.reply['outcome'] === 'failed') {
    const issues = (Array.isArray(e.reply['issues']) ? e.reply['issues'] : []) as Record<string, unknown>[];
    return [
      ...(existsSync(e.out) ? ['the failed export left its file behind'] : []),
      ...(e.reply['code'] === 'asset.roundtrip' ? [] : [`the export failed ${String(e.reply['code'])}, not asset.roundtrip`]),
      ...(issues.some((i) => i['code'] === 'roundtrip.keys' && i['clip'] === 'act' && i['keys'] === KEYS - 1) ? [] : [`no roundtrip.keys issue names act and ${KEYS - 1} keys: ${shown(e.reply['issues'] ?? null)}`]),
    ];
  }
  if (e.reply['outcome'] === 'exported' && existsSync(e.out)) {
    return actFailures(readGlb(readFileSync(e.out))).length ? [] : ['the planted export was answered exported and its file passes the bake-range assertion'];
  }
  return [`the planted export is neither failed nor exported with a file: ${shown(e.reply)}`];
}

describe(`${AC[4]} the upstream 3D suite's bake-range test, every curve's key count and last key, on our export`, () => {
  it(`${AC[4]} every curve of the 2 s clip baked at 120 Hz holds 241 keys with the last at 2 s, and every curve of the looping clip 240 keys with none at 2 s`, () => {
    const g = readGlb(exportedBytes(exportBoth(), 'the arm and its looping clip'));
    none([...actFailures(g), ...cycleFailures(g)], 'every curve over the bake range');
  }, TIMEOUT);

  it(`${AC[4]} the planted writer that drops the closing key of the non-looping clip is rejected by the same count-and-last-key assertion`, () => {
    none(rejectedFailures(exportBoth('drops_closing_key')), 'drops_closing_key is rejected');
  }, TIMEOUT);
});
