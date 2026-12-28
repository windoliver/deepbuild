import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, ISSUE, REPO, drawScenes, finalOf, inconclusive, isRecordedCall, middleOf, readNamedPng, requireMetal, sha256, shown, storybook, useDir, useGpu,
  type JsonValue,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const TASTE = join(REPO, 'tests', 'acceptance', String(ISSUE), 'TASTE.json');
const SHOTS = join(REPO, 'target', 'acceptance', String(ISSUE));
const NAME = 'storybook-castle-middle.png';

describe(`AC6 ${AC.shown} the middle frame, shown, reads as an original storybook castle at night`, () => {
  it(`AC6 ${AC.shown} the run draws the middle frame at 1280 × 800 and the taste call recorded on exactly that picture says it reads as an original storybook castle at night; without one it is INCONCLUSIVE, never PASS`, () => {
    const scene = storybook();
    requireMetal();
    const out = dir();
    const [[shot]] = drawScenes(gpu(), out, [{ scene, times: [middleOf(scene.doc)], targets: ['final'] }]);
    finalOf(out, shot!);
    const png = readNamedPng(out, shot!);
    const hash = sha256(png);
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, NAME), png);
    console.log(`${AC.shown}: the middle frame, at ${shot!.t} s, drawn in this run:\n  target/acceptance/${ISSUE}/${NAME}  ${hash}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show target/acceptance/${ISSUE}/${NAME} (${hash}) and record the call in tests/acceptance/${ISSUE}/TASTE.json`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = isRecordedCall(parsed, AC.shown);
    expect(call.problems, 'TASTE.json is a taste call on this criterion').toEqual([]);
    if (call.screenshots[NAME] !== hash) inconclusive(`the recorded call was made on another picture: ${NAME} recorded ${shown(call.screenshots[NAME])}, drawn ${hash}`);
    if (call.verdict === 'looks_wrong') expect.fail(`the taste call (${call.who}, ${call.when}) says the middle frame does not read as an original storybook castle at night${call.note ? `: ${call.note}` : ''}`);
  }, 3_600_000);
});
