import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC7, ID, NAMES, SHOWN, SIZE, TASTE, TIMEOUT, attachedPictures, besideAt8, deliver, drawingWorld, firstOff, flatArgs, inconclusive, job, png, recordedResult,
  sha256, shaOf, statusOf, stored, unpng, type Image, type Side,
} from './helpers.ts';

const PROMPTS: Record<Side, string> = { plain: 'the creature, flat, reduced', outlined: 'the creature, flat, reduced with an outline' };
const ASKS: Record<Side, Record<string, number>> = { plain: {}, outlined: { outline: 0 } };

describe(`${AC7} the recorded flat result beside its reduced frame at 8 times its size, with and without the outline, and the one taste call on them`, () => {
  it(`${AC7} the check run draws the recorded flat result beside the job's own reduced frame.0 at 8 times its size, without and with outline 0, the pictures attached by media.json are exactly these, and the recorded call on them says the frame looks right; with no call, or a call on other pictures, the run is INCONCLUSIVE, never PASS`, async () => {
    const attached = attachedPictures();
    if (typeof attached === 'string') inconclusive(`no attached picture holds the recorded flat result: ${attached}`);
    const pictures = attached as Exclude<typeof attached, string>;
    const source = recordedResult(pictures.plain.image, pictures.plain.image.height);
    expect([source.width, source.height], 'the recorded flat result is 1,024 × 1,024 px').toEqual([1024, 1024]);

    const w = await drawingWorld();
    deliver(w, { [PROMPTS.plain]: png(source), [PROMPTS.outlined]: png(source) });
    const frames = {} as Record<Side, Image>;
    for (const side of Object.keys(NAMES) as Side[]) {
      const r = await job(w, flatArgs(PROMPTS[side], ASKS[side]));
      expect(statusOf(r), `the flat ask ${side === 'plain' ? 'without an outline' : 'with outline 0'} is reduced and kept: ${r.text.slice(0, 1500)}`).toBe('done');
      const bytes = stored(w, shaOf(r, 'frame.0'));
      expect(bytes, `the job's frame.0 ${shaOf(r, 'frame.0') || '(no hash)'} is in the evidence store`).not.toBeNull();
      frames[side] = unpng(bytes!);
      expect([frames[side].width, frames[side].height], `the job's frame.0 ${side === 'plain' ? 'without an outline' : 'with outline 0'} has the asked size`).toEqual(SIZE);
    }

    mkdirSync(SHOWN, { recursive: true });
    const drawn = {} as Record<Side, Image>;
    const hashes = {} as Record<Side, string>;
    for (const side of Object.keys(NAMES) as Side[]) {
      drawn[side] = besideAt8(source, frames[side]);
      const file = png(drawn[side]);
      writeFileSync(join(SHOWN, NAMES[side]), file);
      hashes[side] = sha256(file);
    }
    const listed = (Object.keys(NAMES) as Side[]).map((s) => `  target/evidence/2423-redraft-ac7/${NAMES[s]}  ${hashes[s]}`).join('\n');
    console.log(`${AC7}: the check run's pictures, from the job's own frame.0:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: push these with node scripts/evidence-media.mjs push 2423 <file>…, attach them to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/2423/flat/TASTE.json`);
    let call: Record<string, unknown>;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2423, ID]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const by = `${String(call['who'])}, ${String(call['when'])}`;
    const shots = (call['screenshots'] ?? {}) as Record<string, unknown>;
    const named = Object.values(NAMES);
    if (Object.keys(shots).sort().join() !== [...named].sort().join()) inconclusive(`the recorded call (${by}) names ${JSON.stringify(Object.keys(shots))}, not the two pictures ${named.join(' and ')}`);
    for (const side of Object.keys(NAMES) as Side[]) {
      const p = pictures[side];
      if (shots[p.name] !== p.sha256) inconclusive(`the recorded call (${by}) was made on ${p.name} ${String(shots[p.name])}, and the picture attached under that name is ${p.sha256}`);
      const off = firstOff(drawn[side], p.image, source);
      if (off) inconclusive(`the recorded call (${by}) was made on other pixels than this run's ${NAMES[side]} (${side === 'plain' ? 'without an outline' : 'with outline 0'}): ${off}; this run's pictures are written for a new call\n${listed}`);
    }
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${by}) says the reduced frame doesn't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC7}: the taste call (${by}) on exactly these pictures: looks right`);
  }, TIMEOUT); // deadline: a first hub start may build its binaries, which takes many minutes on a shared Mac
});
