import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, useBinary, useTemp } from '../499/video/helpers.ts';
import { answered, bgraFrame, decodeCall, importCall, scenario, sha256, showRun, type JsonObject } from '../1488/helpers.ts';
import { GRID_SIDE, PALETTE, PLANT, gridPng, intakeOf, keptFixtures, pixelGrid, pngOf } from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('2380-keep');
// deadline: one or two deep-show runs of a few small imports, far under an hour even on a loaded machine
const TIMEOUT = 3_600_000;

function hashFailures(file: string, reply: JsonObject | undefined, evidence: string, what: string): string[] {
  const i = intakeOf(reply, evidence, file, what);
  const want = sha256(bytesOf(file));
  return i.sha === want ? [] : [`${what}: the asset hash is ${i.sha}, not the file's ${want}: intake changed a picture it must keep byte for byte`];
}
const files = new Map<string, Buffer>();
const bytesOf = (file: string): Buffer => files.get(file)!;
function put(dir: string, name: string, bytes: Buffer): string {
  const file = join(dir, name);
  writeFileSync(file, bytes);
  files.set(file, bytes);
  return file;
}

describe('AC2 #2380.22c29f63 untagged, sRGB-tagged and sRGB-equivalent stills kept byte for byte', () => {
  it('AC2 #2380.22c29f63 a PNG with no tag, one with the sRGB tag and one whose embedded profile has sRGB\'s primaries and curve each keep their asset hash through intake, and the 16-color sRGB-tagged pixel fixture passes pixel.grid with every color exact', async () => {
    const dir = temp();
    const evidence = join(dir, 'evidence');
    const kept = keptFixtures().map((f, k) => ({ ...f, file: put(dir, `kept-${k}.png`, f.bytes) }));
    const grid = put(dir, 'grid.png', gridPng());
    const out = join(dir, 'decoded');
    const replies = answered(showRun(showBin(), scenario(evidence, [...kept.map((f) => importCall(f.file)), importCall(grid), decodeCall(grid, out)])), 'the intakes of the four PNGs, then the worker\'s decode of the pixel fixture') as JsonObject[];
    const failures = [
      ...kept.flatMap((f, k) => hashFailures(f.file, replies[k], evidence, f.name)),
      ...hashFailures(grid, replies[kept.length], evidence, 'the 16-color pixel fixture'),
    ];
    expect(failures, failures.join(' | ')).toEqual([]);

    const gridHolds = await pixelGrid(REPO);
    const asset = intakeOf(replies[kept.length], evidence, grid, 'the 16-color pixel fixture');
    expect(gridHolds([{ name: 'the pixel fixture asset', bytes: asset.bytes! }], PALETTE, 1), 'pixel.grid passes the kept asset, every color exact').toEqual([]);
    const frame = bgraFrame(out, replies[kept.length + 1]!);
    expect(typeof frame === 'string' ? frame : '', 'the decode worker decodes the pixel fixture').toBe('');
    const decoded = frame as Exclude<typeof frame, string>;
    expect(decoded.size, `the decode keeps the fixture's ${GRID_SIDE} × ${GRID_SIDE}`).toEqual([GRID_SIDE, GRID_SIDE]);
    const drawn = pngOf(GRID_SIDE, GRID_SIDE, decoded.image.rgba, { kind: 'none' }, 4);
    expect(gridHolds([{ name: 'the pixel fixture as the worker decodes it', bytes: drawn }], PALETTE, 1), 'pixel.grid passes the worker\'s decode of the fixture, every color exact').toEqual([]);
    console.log(`AC2 #2380.22c29f63 kept: ${[...kept.map((f) => f.file), grid].map((f) => sha256(bytesOf(f))).join(', ')}`);
  }, TIMEOUT);

  it('AC2 #2380.22c29f63 planted intake_converts_every_tagged converts the sRGB-tagged pixel fixture, changes its hash and fails', () => {
    const dir = temp();
    const evidence = join(dir, 'evidence');
    const grid = put(dir, 'grid.png', gridPng());
    const [reply] = answered(showRun(showBin(), scenario(evidence, [importCall(grid)], PLANT.convertsEveryTagged)), `planted ${PLANT.convertsEveryTagged}: the intake of the pixel fixture`) as [JsonObject];
    const failures = hashFailures(grid, reply, evidence, `planted ${PLANT.convertsEveryTagged}: the 16-color pixel fixture`);
    expect(failures.length, `the hash check fails on the plant: ${failures.join(' | ') || 'no failure'}`).toBe(1);
    console.log(`AC2 #2380.22c29f63 planted ${PLANT.convertsEveryTagged} fails as it should: ${failures[0]}`);
  }, TIMEOUT);
});
