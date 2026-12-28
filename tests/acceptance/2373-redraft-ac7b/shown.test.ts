import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CRITERION, REPO, SCALE, SIZE, TIMEOUT, deliveredTo, drawArgs, drawingWorld, enlarged, firstDifference, fixture, gridOver, inconclusive, job,
  png, recordedCall, recordedPicture, refusedNothingStored, sha256, storedFrame, unpng,
} from './helpers.ts';

const ISSUE = 2373;
const TASTE = join(REPO, 'tests', 'acceptance', String(ISSUE), 'pixel', 'TASTE.json');
const SHOWN = join(REPO, 'target', 'evidence', '2373-redraft-ac7b');
const NAMES = ['recorded-result.png', 'snapped-8x.png', 'refused-with-grid.png'] as const;
const PROMPTS = {
  kept: 'pixel art: a 64 × 64 scene of flat rectangles in the 16-color fixture palette',
  refused: 'pixel art: a 64 × 64 mosaic in the 16-color fixture palette',
} as const;

describe(`${CRITERION} the check run's pictures of the recorded result, its snapped frame and the refused result, and the one taste call on them`, () => {
  it(`${CRITERION} the check run takes the recorded result, its snapped frame drawn at 8 times its size and the refused result with the asked grid drawn over it from the job's own runs, and the recorded call on exactly those pictures says the snapped frame looks right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const w = await drawingWorld({ [PROMPTS.kept]: fixture('recorded.png'), [PROMPTS.refused]: fixture('refused.png') });
    const kept = await job(w, drawArgs(PROMPTS.kept));
    const frame = storedFrame(w, kept, 'the drawing of the recorded result');
    const recorded = deliveredTo(w, PROMPTS.kept);
    const refusedRun = await job(w, drawArgs(PROMPTS.refused));
    const refused = deliveredTo(w, PROMPTS.refused);
    const reason = refusedNothingStored(w, refusedRun, refused, 'the drawing of the refused result');

    const pictures: Record<(typeof NAMES)[number], Buffer> = {
      'recorded-result.png': recorded,
      'snapped-8x.png': png(enlarged(frame, SCALE)),
      'refused-with-grid.png': png(gridOver(unpng(refused), [SIZE, SIZE])),
    };
    mkdirSync(SHOWN, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((n) => { writeFileSync(join(SHOWN, n), pictures[n]); return [n, sha256(pictures[n])]; })) as Record<string, string>;
    const listed = NAMES.map((n) => `  target/evidence/2373-redraft-ac7b/${n}  ${hashes[n]}`).join('\n');
    console.log(`${CRITERION}: the check run's pictures (the refused run: ${reason.slice(0, 300)}):\n${listed}`);

    const call = recordedCall(TASTE, ISSUE);
    if (!call) inconclusive(`no taste call is recorded: attach these to the PR (node scripts/evidence-media.mjs push ${ISSUE} <file>), show them to the owner\n${listed}\nand record the answer in tests/acceptance/${ISSUE}/pixel/TASTE.json (README: The taste call)`);
    const named = Object.keys(call!.screenshots).sort();
    if (named.join() !== [...NAMES].sort().join()) inconclusive(`the recorded call (${call!.who}, ${call!.when}) names the pictures ${named.join(', ')}, not ${NAMES.join(', ')}`);
    const other: string[] = [];
    for (const n of NAMES) {
      const hash = call!.screenshots[n]!;
      if (hash === hashes[n]) continue;
      const seen = recordedPicture(ISSUE, n, hash);
      if (typeof seen === 'string') { other.push(`${n}: ${seen}`); continue; }
      let differs: string | null;
      try { differs = firstDifference(unpng(pictures[n]), unpng(seen)); } catch (e) { differs = `the recorded picture can't be read: ${e instanceof Error ? e.message : String(e)}`; }
      if (differs) other.push(`${n} differs from the picture the call was made on (${hash}): ${differs}`);
    }
    if (other.length) inconclusive(`the recorded call (${call!.who}, ${call!.when}) wasn't shown to be made on this run's pictures:\n  ${other.join('\n  ')}\nthis run's are written for a new call`);
    if (call!.verdict === 'looks_wrong') expect.fail(`the taste call (${call!.who}, ${call!.when}) says the snapped frame doesn't look right${call!.note ? `: ${call!.note}` : ''}`);
  }, TIMEOUT); // deadline: a hub start, two drawing runs with their checks, and a git read of the recorded pictures, bounded at an hour so a stuck run ends instead of hanging the lane
});
