import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FIXTURE_LOOK, REPO, TASTE, TIMEOUT, at, brief, docId, fixtureDoc, fixtureProgram, inconclusive, isObject, none, presentedFailures, putEvidence, readTaste,
  runShow, scenario, sha256, showCall, useBin, useFolders, type JsonObject, type JsonValue,
} from './helpers.ts';

const CRITERION = '#5984.e682e752';
const NAME = 'slow-spans.mp4';
const SHOTS = join(REPO, 'docs', 'evidence', '5984');
const RANGE = [at(2.5), at(12.5)] as const;
const UNABLE = ['gpu_unavailable', 'unsupported_platform', 'encoder_unavailable'];

const show = useBin('deep-show');
const folders = useFolders();

describe(`${AC[8]} the recording of the fixture entering, holding and leaving a slow span, and the one taste call on it`, () => {
  it(`${AC[8]} the check run exports the fixture from 2.5 s to 12.5 s from the canvas's own frames, and the recorded call on exactly that recording says it looks right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const p = fixtureProgram();
    const ev = folders();
    const out = folders();
    putEvidence(ev, [p, FIXTURE_LOOK]);
    const doc = docId(81);
    const file = join(out, NAME);
    const r = runShow(show(), scenario(ev, [doc], [
      showCall(doc, fixtureDoc(p)),
      { call: 'export', doc, out: file, range: [...RANGE], video: { codec: 'h264' }, size: [960, 540] },
    ]), 'the fixture exported');
    none(presentedFailures(r[0]!, 'the fixture'), 'the fixture is presented');
    const exported = r[1]!;
    if (exported['outcome'] !== 'exported' && UNABLE.some((code) => JSON.stringify(exported).includes(`"${code}"`))) inconclusive(`the export can't draw here: ${brief(exported, 600)}`);
    expect(exported['outcome'], `the fixture is exported: ${brief(exported, 1200)}`).toBe('exported');
    expect(existsSync(file), 'the recording is written').toBe(true);
    const bytes = readFileSync(file);
    const hash = sha256(bytes);
    mkdirSync(SHOTS, { recursive: true });
    copyFileSync(file, join(SHOTS, NAME));
    const listed = `  docs/evidence/5984/${NAME}  ${hash}`;
    console.log(`${AC[8]}: the check run's recording:\n${listed}`);

    const call = readTaste();
    if (call === null) inconclusive(`no taste call is recorded: attach this recording to the PR, show it to the owner\n${listed}\nand record the answer in ${TASTE.slice(REPO.length + 1)}`);
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as JsonObject;
    expect(c['issue'], 'TASTE.json: issue').toBe(5984);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (isObject(c['screenshots']) ? c['screenshots'] : {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded), 'TASTE.json names the recording').toEqual([NAME]);
    if (recorded[NAME] !== hash) inconclusive(`the recorded call was made on another recording than this run's (${brief(recorded[NAME])}); this run's is written for a new call`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says it doesn't look right`);
  }, TIMEOUT);
});
