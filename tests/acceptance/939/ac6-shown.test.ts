import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, sha256 } from '../190/helpers.ts';
import { Pool, lockPlay, macOnly, type Obj } from '../556/helpers.ts';
import { ROUTE_RATE, ROUTE_STEPS, SEED, routePolicy, sidePlay } from './fixtures.ts';
import { AC, TIMEOUT, fixturePiece, logicBin, packOf, prebuild, sideInterface, sideLib, sidePiece, type JsonObject } from './helpers.ts';
import { LADDER, ONE_WAY } from './rules.ts';
import { PATHS } from './stage.ts';

prebuild(() => { logicBin(); });

const EVIDENCE = join(REPO, 'docs', 'evidence', '939');
const TASTE = join(REPO, 'tests', 'acceptance', '939', 'TASTE.json');
const NAMES = ['one-way-mid-run.png', 'ladder-mid-run.png', 'side-level.png', 'side-level-run.apng'] as const;
type Name = (typeof NAMES)[number];
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const chunks = (png: Buffer): string[] => {
  const found: string[] = [];
  for (let at = 8; at + 8 <= png.length; at += 12 + png.readUInt32BE(at)) found.push(png.toString('latin1', at + 4, at + 8));
  return found;
};

interface Taste { issue?: number; criterion?: string; verdict?: string | null; who?: string; when?: string; files?: Record<string, string>; note?: string }
function tasteOutcome(call: Taste | null, hashes: Record<string, string>): { outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; why: string } {
  if (call === null || call.verdict === null || call.verdict === undefined) return { outcome: 'INCONCLUSIVE', why: 'no taste call is recorded for these pictures (no TASTE.json, or one with no verdict)' };
  if (call.issue !== 939 || call.criterion !== AC[6]) return { outcome: 'INCONCLUSIVE', why: `the recorded call is on ${String(call.issue)} ${String(call.criterion)}, not 939 ${AC[6]}` };
  if (!call.who?.trim() || !call.when || Number.isNaN(Date.parse(call.when))) return { outcome: 'INCONCLUSIVE', why: 'the taste call names no one or no time' };
  const sorted = (o: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(o).sort()));
  if (sorted(call.files ?? {}) !== sorted(hashes)) return { outcome: 'INCONCLUSIVE', why: `the recorded call was made on other pictures than this run's: ${sorted(call.files ?? {})}` };
  if (call.verdict === 'looks_right') return { outcome: 'PASS', why: `${call.who} at ${call.when}` };
  if (call.verdict === 'looks_wrong') return { outcome: 'FAIL', why: `the taste call says they don't look right: ${call.note ?? ''}` };
  return { outcome: 'INCONCLUSIVE', why: `the taste call's verdict is ${String(call.verdict)}` };
}

async function shot(pool: Pool, piece: JsonObject, run: Obj, at: number, what: string): Promise<{ still: Buffer; reply: Obj }> {
  const reply = await pool.play({ seed: SEED, values: [], ...run, piece, frames: [0, at, ...((run['frames'] as number[] | undefined) ?? [])] });
  expect(reply['ok'], `the replica plays ${what}: ${JSON.stringify(reply).slice(0, 600)}`).toBe(true);
  const frames = reply['frames'] as { step: number; sha256: string }[];
  const [first, mid] = [frames.find((f) => f.step === 0), frames.find((f) => f.step === at)];
  expect([first !== undefined, mid !== undefined], `the play of ${what} keeps its frames at steps 0 and ${at}`).toEqual([true, true]);
  expect(mid!.sha256, `${what} mid-run, at step ${at}, draws another frame than its start`).not.toBe(first!.sha256);
  const still = readFileSync(join(pool.replicas[0]!.out, 'frames', `${mid!.sha256}.png`));
  expect([sha256(still), still.subarray(0, 8).equals(PNG)], `the frame of ${what} at step ${at} is a PNG kept under its hash`).toEqual([mid!.sha256, true]);
  return { still, reply };
}

describe(`${AC[6]} the pictures of the one-way ledge and ladder fixtures mid-run and of a side level a policy bot plays, with a recording of that run, and the one taste call on them`, () => {
  it(`${AC[6]} the check run takes the three screenshots and the recording from the replica's own frames, and the run reads INCONCLUSIVE unless a recorded taste call on exactly these files says they look right`, async () => {
    macOnly();
    const { fp, iface } = sideInterface();
    const lib = sideLib();
    const pool = await Pool.open(1, { keep: PATHS });
    const fixture = (name: string): JsonObject => fixturePiece(fp.fixture(iface, name), lib, [packOf(lib)], fp.assets);
    const ledge = await shot(pool, fixture('one_way'), { span: { steps: ONE_WAY.steps } }, 60, 'the one_way fixture');
    const rungs = await shot(pool, fixture('ladder'), { span: { steps: LADDER.steps } }, 120, 'the ladder fixture');
    const play = await lockPlay(sidePlay());
    const level = await shot(pool, sidePiece({ rate: ROUTE_RATE }), { span: { steps: ROUTE_STEPS }, bot: routePolicy(), play, values: PATHS, frames: [60, 150, 269], recording: true }, 230, 'the side level under the policy bot');
    const won = ((level.reply['values'] as Obj)['hero.won'] as unknown[]).findIndex((v) => Number(Array.isArray(v) ? v[0] : v) === 1);
    expect(won, 'the policy bot plays the side level to its exit').toBe(261);
    expect(typeof level.reply['recording'], 'the play that asked for a recording answers its hash').toBe('string');
    const video = readFileSync(join(pool.replicas[0]!.out, 'frames', `${String(level.reply['recording'])}.png`));
    expect([sha256(video), video.subarray(0, 8).equals(PNG)], 'the recording is kept under its hash').toEqual([level.reply['recording'], true]);
    expect(chunks(video), 'the recording is an animated PNG').toEqual(expect.arrayContaining(['acTL', 'fcTL', 'fdAT']));
    expect(chunks(video).filter((c) => c === 'fcTL').length, 'the recording holds the run\'s kept frames').toBeGreaterThanOrEqual(5);

    const files: Record<Name, Buffer> = { 'one-way-mid-run.png': ledge.still, 'ladder-mid-run.png': rungs.still, 'side-level.png': level.still, 'side-level-run.apng': video };
    mkdirSync(EVIDENCE, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const name of NAMES) {
      hashes[name] = sha256(files[name]);
      const kept = join(EVIDENCE, name);
      if (!existsSync(kept) || sha256(readFileSync(kept)) !== hashes[name]) writeFileSync(kept, files[name]);
    }
    console.log(`${AC[6]}: the check run's pictures, in docs/evidence/939:\n${Object.entries(hashes).map(([f, h]) => `  ${f}  ${h}`).join('\n')}`);

    const call = existsSync(TASTE) ? JSON.parse(readFileSync(TASTE, 'utf8')) as Taste : null;
    const { outcome, why } = tasteOutcome(call, hashes);
    if (outcome === 'INCONCLUSIVE') expect.fail(`INCONCLUSIVE: ${AC[6]}: ${why}; this is not a pass`);
    expect(outcome, why).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[6]} the taste call's rule: nothing recorded, or a call on other files, is INCONCLUSIVE; looks_wrong fails; only looks_right on exactly these files passes`, () => {
    const files = { 'a.png': 'aa', 'b.apng': 'bb' };
    const call: Taste = { issue: 939, criterion: AC[6], verdict: 'looks_right', who: 'the owner', when: '2026-12-01T12:00:00Z', files };
    expect(tasteOutcome(call, files).outcome).toBe('PASS');
    expect(tasteOutcome(null, files).outcome).toBe('INCONCLUSIVE');
    expect(tasteOutcome({ ...call, verdict: null }, files).outcome).toBe('INCONCLUSIVE');
    expect(tasteOutcome({ ...call, files: { ...files, 'a.png': 'other' } }, files).outcome).toBe('INCONCLUSIVE');
    expect(tasteOutcome({ ...call, files: { 'a.png': 'aa' } }, files).outcome).toBe('INCONCLUSIVE');
    expect(tasteOutcome({ ...call, who: '' }, files).outcome).toBe('INCONCLUSIVE');
    expect(tasteOutcome({ ...call, criterion: '#939.00000000' }, files).outcome).toBe('INCONCLUSIVE');
    expect(tasteOutcome({ ...call, verdict: 'looks_wrong', note: 'the ledge draws under the box' }, files).outcome).toBe('FAIL');
  });
});
