import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, blocked, inconclusive, isObject, useBinary, useTemp } from '../499/video/helpers.ts';
import { answered, importCall, readPng, scenario, sha256, show, showRun, type JsonObject } from '../1488/helpers.ts';
import {
  P3_COLORS, P3_EXPECTED, P3_SIZE, PLANT, PROFILE_NAME, assetImage, bandWant, checkFixtures, chunksOf, intakeOf, madeByColor, p3Png, pixelFailures,
  rgbAt, stored, tuple,
} from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('2380-convert');
// deadline: two deep-show runs of one small import each, far under an hour even on a loaded machine
const TIMEOUT = 3_600_000;

function importP3(dir: string, n: string, planted?: string): { file: string; evidence: string; reply: JsonObject } {
  const file = join(dir, 'p3.png');
  if (!existsSync(file)) writeFileSync(file, p3Png());
  const evidence = join(dir, `evidence-${n}`);
  const run = showRun(showBin(), scenario(evidence, [importCall(file)], planted));
  const [reply] = answered(run, `${planted ? `planted ${planted}: ` : ''}the ${n} intake of the Display P3 PNG`) as [JsonObject];
  return { file, evidence, reply };
}

describe('AC1 #2380.b1328a1e a still tagged Display P3 converted to sRGB once, at intake', () => {
  it('AC1 #2380.b1328a1e the Display P3 PNG of (200, 100, 50), (100, 160, 120) and (128, 128, 128) converts at intake to an sRGB PNG within one code of (215, 93, 31), (78, 162, 116) and (128, 128, 128); made_by names the source and the profile, and two intakes give one hash', () => {
    checkFixtures();
    const dir = temp();
    const first = importP3(dir, 'first');
    const source = sha256(readFileSync(first.file));
    const i = intakeOf(first.reply, first.evidence, first.file, 'the first intake');
    expect(i.sha, `the asset is a converted PNG, not the tagged file ${source} kept as stored`).not.toBe(source);
    expect(existsSync(stored(first.evidence, i.sha)), `the evidence store keeps the converted asset ${i.sha}`).toBe(true);
    const img = assetImage(i, 'the converted asset');
    expect([img.width, img.height], `the converted PNG keeps the fixture's ${P3_SIZE.join(' × ')}`).toEqual(P3_SIZE);
    const ihdr = chunksOf(i.bytes!).find((c) => c.type === 'IHDR')!.body;
    expect(ihdr[8], 'the converted PNG has 8 bits a channel').toBe(8);
    const failures = pixelFailures(img, bandWant(P3_COLORS, P3_EXPECTED), 'the converted asset');
    expect(failures, failures.slice(0, 6).join(' | ')).toEqual([]);

    const made = i.asset['made_by'];
    expect(isObject(made), `the converted asset has made_by: ${show(i.asset)}`).toBe(true);
    expect((made as JsonObject)['input'], `made_by.input names the source PNG by its SHA-256: ${show(made)}`).toBe(source);
    expect(existsSync(stored(first.evidence, source)) && sha256(readFileSync(stored(first.evidence, source))) === source, `the evidence store keeps the source PNG under ${source}`).toBe(true);
    const color = madeByColor(i.asset);
    expect(color?.['from'], `made_by.color.from names the profile "${PROFILE_NAME}": ${show(made)}`).toBe(PROFILE_NAME);
    expect(color?.['clipped'], `made_by.color.clipped counts no clipped pixel in a fixture inside sRGB: ${show(made)}`).toBe(0);

    const second = importP3(dir, 'second');
    const again = intakeOf(second.reply, second.evidence, second.file, 'the second intake');
    expect(again.sha, 'the second intake, in its own process and evidence store, gives the same asset hash').toBe(i.sha);
    console.log(`AC1 #2380.b1328a1e the Display P3 PNG ${source} became ${i.sha}: ${P3_COLORS.map((c, k) => `${tuple(c)} → ${tuple(rgbAt(img, k * 4 + 1, 1))}`).join(', ')}`);
  }, TIMEOUT);

  it('AC1 #2380.b1328a1e planted intake_keeps_profile_bytes keeps the stored bytes, draws (200, 100, 50) and fails, naming the pixel and both values', () => {
    const dir = temp();
    const run = importP3(dir, 'planted', PLANT.keepsBytes);
    const i = intakeOf(run.reply, run.evidence, run.file, `planted ${PLANT.keepsBytes}`);
    const failures = pixelFailures(assetImage(i, `planted ${PLANT.keepsBytes}`), bandWant(P3_COLORS, P3_EXPECTED), `planted ${PLANT.keepsBytes}`);
    const named = failures.filter((f) => f.includes('(0, 0)') && f.includes('(200, 100, 50)') && f.includes('(215, 93, 31)'));
    expect(named.length, `the check fails on the plant at the pixel (0, 0), naming (200, 100, 50) and (215, 93, 31): ${failures.slice(0, 4).join(' | ') || 'no failure'}`).toBe(1);
    console.log(`AC1 #2380.b1328a1e planted ${PLANT.keepsBytes} fails as it should: ${named[0]}`);
  }, TIMEOUT);

  it('AC1 #2380.b1328a1e on the reference Mac the system\'s own conversion of the fixture to sRGB agrees with the intake within one code; elsewhere INCONCLUSIVE', async () => {
    const { fingerprint, references } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => Record<string, unknown>; references: Record<string, unknown>[] };
    const machine = fingerprint();
    const on = references.some((r) => ['model', 'chip', 'memoryBytes'].every((k) => machine[k] === r[k]));
    if (!on) inconclusive(`the system's own conversion is compared on a reference Mac (${references.map((r) => String(r['name'])).join(' or ')}); this machine is ${String(machine['model'])} / ${String(machine['chip'])} / ${String(machine['memoryBytes'])} B`);
    const sips = '/usr/bin/sips';
    const srgb = '/System/Library/ColorSync/Profiles/sRGB Profile.icc';
    if (!existsSync(sips) || !existsSync(srgb)) blocked(`the system's conversion runs ${sips} to ${srgb}, and this Mac lacks one`);
    const dir = temp();
    const run = importP3(dir, 'compared');
    const ours = assetImage(intakeOf(run.reply, run.evidence, run.file, 'the intake'), 'the converted asset');
    const out = join(dir, 'system.png');
    // deadline: one sips conversion of a 12 × 4 picture, bounded so a stuck tool fails the test
    execFileSync(sips, ['-m', srgb, run.file, '--out', out], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 });
    const system = readPng(readFileSync(out));
    expect([system.width, system.height], 'the system\'s conversion keeps the fixture\'s size').toEqual(P3_SIZE);
    const failures = pixelFailures(ours, (x, y) => ({ expected: rgbAt(system, x, y), stored: P3_COLORS[Math.floor(x / 4)]! }), 'the intake beside the system\'s own conversion');
    expect(failures, failures.slice(0, 6).join(' | ')).toEqual([]);
    console.log(`AC1 #2380.b1328a1e the system's conversion: ${P3_COLORS.map((c, k) => `${tuple(c)} → ${tuple(rgbAt(system, k * 4 + 1, 1))}`).join(', ')}`);
  }, TIMEOUT);
});
