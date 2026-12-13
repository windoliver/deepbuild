import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AC7, ASKED, CRITERION, MEDIA, NAMES, PROMPTS, SCALE, SHOWN, TASTE, TIMEOUT,
  atScale, attachedFile, cleanup, delivered, drawingArgs, drawingWorld, evidencePngs, firstDifference, fixture, pixelHash, png, refusedProblems, sha256, snappedFrame, unpng, withGrid,
  type Image,
} from './helpers.ts';
import { job } from '../125/jobs/helpers.ts';

afterAll(cleanup, 30_000); // deadline: the hubs and providers this file started are stopped by PID before the worker exits

const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

describe(`${AC7} the recorded result, its snapped frame at 8 times and the refused result under the asked grid, shown, and the one taste call on them`, () => {
  it(`${AC7} the check run takes the three pictures from the drawing job's own output, they are the pictures attached to the PR and judged, and the recorded call on them says the snapped frame looks right; with no call on them the run is INCONCLUSIVE, never PASS`, async () => {
    const recordedBytes = fixture('recorded.png');
    const refusedBytes = fixture('refused.png');
    const w = await drawingWorld({ [PROMPTS.recorded]: recordedBytes, [PROMPTS.refused]: refusedBytes });

    const kept = await job(w, drawingArgs(PROMPTS.recorded));
    const { frame, problems } = snappedFrame(w, kept);
    expect(problems, `the recorded result snaps to a stored ${ASKED} × ${ASKED} frame:\n  ${problems.join('\n  ')}`).toEqual([]);
    const source = delivered(w, PROMPTS.recorded);
    expect(source, 'the job downloaded the recorded result from the provider').not.toBeNull();

    const before = evidencePngs(w);
    const refused = await job(w, drawingArgs(PROMPTS.refused));
    const refusal = refusedProblems(w, refused, before);
    expect(refusal, `the refused result is refused with pixel.no_grid and stores nothing:\n  ${refusal.join('\n  ')}`).toEqual([]);
    const refusedSource = delivered(w, PROMPTS.refused);
    expect(refusedSource, 'the job downloaded the refused result from the provider').not.toBeNull();

    const refusedImage = unpng(refusedSource!);
    const pictures: Record<string, { bytes: Buffer; image: Image }> = {
      [NAMES.recorded]: { bytes: source!, image: unpng(source!) },
      [NAMES.snapped]: (() => { const image = atScale(frame!, SCALE); return { bytes: png(image), image }; })(),
      [NAMES.refused]: (() => { const image = withGrid(refusedImage, ASKED); return { bytes: png(image), image }; })(),
    };
    expect(pictures[NAMES.snapped]!.image.width, 'the snapped frame is drawn at 8 times its size').toBe(ASKED * SCALE);
    expect([refusedImage.width, refusedImage.height], 'the refused result is drawn at its own size under the asked grid').toEqual([pictures[NAMES.refused]!.image.width, pictures[NAMES.refused]!.image.height]);

    mkdirSync(SHOWN, { recursive: true });
    const listed = Object.entries(pictures).map(([name, p]) => {
      writeFileSync(join(SHOWN, name), p.bytes);
      return `  target/evidence/2373/${name}  ${sha256(p.bytes)}  pixels ${pixelHash(p.image)}`;
    }).join('\n');
    console.log(`${CRITERION}: the check run's pictures, ${process.arch}-${process.platform}:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR (node scripts/evidence-media.mjs push 2373 <file>...), show them to the owner\n${listed}\nand record the answer in tests/acceptance/2373/pixel/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2373, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const judged = (call['screenshots'] ?? {}) as Record<string, unknown>;
    if (Object.keys(judged).sort().join(' ') !== Object.keys(pictures).sort().join(' ')) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on ${JSON.stringify(Object.keys(judged))}, not on this run's three pictures`);

    const rows = existsSync(MEDIA) ? (JSON.parse(readFileSync(MEDIA, 'utf8')) as Record<string, unknown>[]) : [];
    for (const [name, p] of Object.entries(pictures)) {
      const hash = String(judged[name]);
      const row = rows.find((r) => r['name'] === name && r['sha256'] === hash);
      if (!row) inconclusive(`the judged ${name} ${hash} is not attached to the PR: docs/evidence/2373/media.json lists no row for it`);
      if (sha256(p.bytes) === hash) continue;
      const attached = attachedFile(String(row!['commit']), name);
      if (!attached || sha256(attached) !== hash) inconclusive(`the judged ${name} ${hash} can't be read from the evidence commit ${String(row!['commit'])} (git fetch origin refs/evidence/2373), so this run's ${sha256(p.bytes)} can't be held to it`);
      const off = firstDifference(p.image, unpng(attached!));
      if (off) inconclusive(`this run's ${name} is not the picture the call (${String(call['who'])}, ${String(call['when'])}) was made on: ${off}; this run's is written for a new call\n${listed}`);
    }

    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the snapped frame doesn't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    expect(call['verdict'], 'the one taste call on the snapped frame').toBe('looks_right');
  }, TIMEOUT);
});
