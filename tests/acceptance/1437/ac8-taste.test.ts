import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, inconclusive } from './helpers.ts';

const EVIDENCE = join(REPO, 'docs', 'evidence', '1437');
const TASTE = join(REPO, 'tests', 'acceptance', '1437', 'TASTE.json');
const NAMES = ['lit-recording.mp4', 'lit-still-0.png', 'lit-still-1.png', 'lit-still-2.png'];

describe(`AC8 ${AC[8]} one taste call on the lit fixture's stills and recording`, () => {
  it(`AC8 ${AC[8]} the recorded taste call on exactly the check run's stills and recording says they look right; with none the run is INCONCLUSIVE`, () => {
    const missing = NAMES.filter((n) => !existsSync(join(EVIDENCE, n)));
    if (missing.length) inconclusive(`the check run's stills and recording are not in docs/evidence/1437/: ${missing.join(', ')} (run ac8-recording.live.test.ts with DEEP_1437_LIVE=1)`);
    const shots = Object.fromEntries(NAMES.map((n) => [n, createHash('sha256').update(readFileSync(join(EVIDENCE, n))).digest('hex')]));
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded on ${JSON.stringify(shots)}; record it in tests/acceptance/1437/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as { issue?: number; criterion?: string; verdict?: string; who?: string; when?: string; screenshots?: Record<string, string>; note?: string };
    const same = JSON.stringify(Object.entries(call.screenshots ?? {}).sort()) === JSON.stringify(Object.entries(shots).sort());
    if (call.issue !== 1437 || call.criterion !== AC[8] || typeof call.who !== 'string' || call.who.trim() === '' || typeof call.when !== 'string' || Number.isNaN(Date.parse(call.when)) || !same) {
      inconclusive(`the taste call in tests/acceptance/1437/TASTE.json isn't one on these files (${JSON.stringify(shots)}): ${JSON.stringify(call).slice(0, 600)}`);
    }
    if (call.verdict === 'looks_wrong') expect.fail(`the taste call by ${call.who} says it doesn't look right${call.note ? `: ${call.note}` : ''}`);
    expect(call.verdict, 'the recorded taste call').toBe('looks_right');
  }, TIMEOUT);
});
