import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetsOf, criterion, encodeApng, evidenceDir, finalOf, frameAt, framesOf, inconclusive, requireMetal, runGpu, sha256, useGpu, useTemp,
  view3dCall, writeJson,
} from './helpers.ts';
import { MAPS, MOSAIC, mosaicDoc, programAsset, rippleDoc, writeMap } from './fixtures.ts';
import { RIPPLE_SIZE, RIPPLE_WRITES, rippleProgram } from './programs.ts';

const gpu = useGpu();
const temp = useTemp();
const STILL = 60;
const RECORDED = 90;

describe(`${AC[8]} one taste call on the renderer's own pictures`, () => {
  it(`${AC[8]} the rings, the 25-map layered texture and a recording of the rings spreading are kept from the renderer's output, and the recorded taste call says they look right`, () => {
    requireMetal();
    const out = temp();
    const program = rippleProgram();
    const maps = Array.from({ length: MAPS }, (_, k) => writeMap(out, k));
    const ripples = writeJson(out, 'ripples', rippleDoc(program, RIPPLE_WRITES));
    const replies = runGpu(gpu(), out, [
      view3dCall({ doc: ripples, size: RIPPLE_SIZE, frames: RECORDED, capture: 'every', assets: assetsOf([programAsset(out, program)]) }),
      view3dCall({ doc: writeJson(out, 'mosaic', mosaicDoc(maps.map((m) => m.sha))), size: [5 * MOSAIC, 5 * MOSAIC], assets: assetsOf(maps) }),
    ], 'AC8 the pictures');
    const rings = framesOf(replies[0]!, 'AC8 the rings');
    const mosaic = frameAt(framesOf(replies[1]!, 'AC8 the layered texture'), 0, 'the layered texture');
    const keep = evidenceDir();
    const kept: [string, string][] = [];
    const still = frameAt(rings, STILL, 'the rings');
    for (const [name, f] of [['rings', still], ['layered-texture', mosaic]] as const) {
      finalOf(out, f, name);
      const path = join(keep, `264-${name}-${f.final!}.png`);
      copyFileSync(join(out, `${f.final!}.png`), path);
      kept.push([path, f.final!]);
    }
    const recording = encodeApng(Array.from({ length: RECORDED }, (_, k) => finalOf(out, frameAt(rings, k, 'the rings'), 'the rings')), 60);
    const recordingSha = sha256(recording);
    const recordingPath = join(keep, `264-rings-spreading-${recordingSha}.png`);
    writeFileSync(recordingPath, recording);
    kept.push([recordingPath, recordingSha]);
    for (const [path, sha] of kept) console.log(`${AC[8]}: kept for the taste call: ${path}  ${sha}`);
    const shas = kept.map(([, sha]) => sha);
    const file = process.env['DEEPBUILD_TASTE_264'];
    if (!file || !existsSync(file)) inconclusive(`no taste call is recorded on these pictures (${shas.join(', ')}); record one in the file DEEPBUILD_TASTE_264 names`);
    const record = JSON.parse(readFileSync(file, 'utf8')) as { criterion?: string; by?: string; screenshots?: string[]; call?: string };
    if (record.criterion !== criterion(8) || typeof record.by !== 'string' || record.by === '' || JSON.stringify([...(record.screenshots ?? [])].sort()) !== JSON.stringify([...shas].sort())) {
      inconclusive(`the taste call at ${file} isn't one on these three pictures (${shas.join(', ')})`);
    }
    console.log(`${AC[8]}: the taste call by ${record.by}: ${record.call}`);
    expect(record.call, 'the recorded taste call').toBe('looks_right');
  }, TIMEOUT);
});
