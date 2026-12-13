import { describe, expect, it } from 'vitest';
import { DRACO, dracoGlb } from './formats.ts';
import { AC, TIMEOUT, brief, convert, joinRunnerTools, notRefusedForRequirement, openWorld, probed, readsTheLaneOnly, refusedFor, startRunner, type License, type Runner, type World } from './helpers.ts';
import { plantedCopyThrough } from './stand-in.ts';

const LICENSE: License = { name: 'CC-BY-4.0', allows: ['export', 'post'] };
const COPY = 'planted-copy-through@1.0.0';
const OUTSIDE_TOOL = 'outside-convert@1.0.0';
const source = dracoGlb(true);

let rigged: Promise<{ w: World; runner: Runner }> | undefined;
function rig(): Promise<{ w: World; runner: Runner }> {
  rigged ??= (async () => {
    const w = await openWorld([{ name: 'part-draco.glb', bytes: source, license: LICENSE }]);
    const runner = await startRunner([COPY], { '/copy': plantedCopyThrough });
    await joinRunnerTools(w, runner, [{ tool: COPY, path: '/copy' }]);
    return { w, runner };
  })();
  return rigged;
}

describe(`${AC[1]} a .glb whose meshes require ${DRACO} is refused by the probe and comes in only through the convert`, () => {
  it(`${AC[1]} the probe refuses a .glb that requires ${DRACO} with extension_required at the item's sha256, naming the extension and the convert, and doesn't refuse it so when the extension is only used`, async () => {
    const [required, used] = await probed([{ name: 'draco-required', glb: source }, { name: 'draco-used', glb: dracoGlb(false) }]);
    refusedFor(required!, DRACO, 'the .glb that requires Draco');
    notRefusedForRequirement(used!, 'the .glb that lists Draco only in extensionsUsed');
  }, TIMEOUT);

  it(`${AC[1]} a planted convert-in that copies the Draco .glb through unchanged fails the job's check with extension_required naming ${DRACO}, keeps nothing, and its file is refused by the probe naming the extension`, async () => {
    const { w, runner } = await rig();
    const r = await convert(w, COPY, { from: 'gltf', to: 'glb' }, [{ name: 'file', file: 'part-draco.glb' }]);
    expect(r.status, `the copy-through convert fails: ${brief(r)}`).toBe('failed');
    expect(r.value.check, brief(r)).toBe('convert.glb');
    expect(String(r.value.reason ?? ''), 'the failure names the extension').toContain(DRACO);
    expect(String(r.value.reason ?? ''), 'the failure carries the code extension_required').toContain('extension_required');
    const copied = runner.wrote['/copy']?.at(-1);
    expect(copied?.equals(source), 'the planted converter wrote the source through unchanged').toBe(true);
    expect(r.value.outputs, 'the failed convert names no output, so no item can name it').toBeUndefined();
    const [reply] = await probed([{ name: 'copied-through', glb: copied! }]);
    refusedFor(reply!, DRACO, 'the copied-through .glb');
  }, TIMEOUT);

  it(`${AC[1]} the Draco .glb converts in to a .glb that requires no extension, whose decoded positions equal the source's bit for bit`, async () => {
    const { w } = await rig();
    const r = await convert(w, OUTSIDE_TOOL, { from: 'gltf', to: 'glb' }, [{ name: 'file', file: 'part-draco.glb' }]);
    readsTheLaneOnly(r, 'the Draco .glb converts in decoded');
  }, TIMEOUT);
});
