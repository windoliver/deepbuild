import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DISK_KIND, DISK_MODULE, MISSING, REFUSED_EXIT, REGISTRY, TIMEOUT, obj, run, scenario, show, start, strs, useEvidence, useShows,
} from './helpers.ts';

const LISTED = ['test-kit-disk'];
const UNLISTED = ['test-kit-disk-unlisted'];
const shows = useShows([LISTED, UNLISTED]);
const evidence = useEvidence();
const ID = CRITERIA[4];

describe(`${ID} a test canvas module that writes a kind to disk with no manifest entry is refused at the seal, naming the module and the kind, and the same module with its entry seals`, () => {
  it(`${ID} test.kit.disk writing test.kit.disk.bake with no manifest entry is refused at the seal, naming test.kit.disk and test.kit.disk.bake`, () => {
    const s = start(shows.bin(UNLISTED), ['run'], [scenario(evidence(), [REGISTRY])], TIMEOUT);
    expect(s.status, `the startup exits ${REFUSED_EXIT} with the seal's refusal; stdout: ${s.stdout.slice(0, 800)}; stderr: ${s.stderr.slice(-800)}`).toBe(REFUSED_EXIT);
    expect(s.lines.length, `the refusal is one line: ${s.stdout.slice(0, 800)}`).toBe(1);
    const line = obj(s.lines[0], 'the refusal');
    expect([line['ok'], line['code'], line['reason']], `the seal refuses for the missing manifest entry: ${show(line)}`).toEqual([false, 'seal_refused', MISSING]);
    expect(strs(line['modules'], 'the refusal: modules'), 'the refusal names the module').toEqual([DISK_MODULE]);
    expect(strs(line['kinds'], 'the refusal: kinds'), 'the refusal names the kind').toEqual([DISK_KIND]);
  }, TIMEOUT);

  it(`${ID} the same module with the manifest entry for test.kit.disk.bake seals`, () => {
    const [reg] = run(shows.bin(LISTED), scenario(evidence(), [REGISTRY]), TIMEOUT);
    expect(strs(reg!['modules'], 'registry: modules'), 'the sealed build holds test.kit.disk').toContain(DISK_MODULE);
  }, TIMEOUT);
});
