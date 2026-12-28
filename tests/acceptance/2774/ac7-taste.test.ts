import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, BLACK, REPO, TIMEOUT, WHITE, drawn, finalCall, frameOf, inconclusive, linearOf, pictureOf, realtimeCall, sha256, useDir, useGpu, type JsonValue } from './helpers.ts';
import { SIZE, ballOn, catching, fromAbove, key } from './scene.ts';
import { liftedFrom, over, overLifted, pngOf, ruledPage, whitePage } from './pages.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = 'docs/evidence/2774';
const TASTE = 'tests/acceptance/2774/TASTE.json';

describe(`${AC[7]} the pictures of the ball's traced shadow beside the real-time one, and the one taste call on them`, () => {
  it(`${AC[7]} the run writes the traced and the real-time ball on a white page and on a ruled page, and the recorded call on exactly those says they look right`, () => {
    const out = dir();
    const doc = ballOn('ball-on-a-page', { material: catching('shadow'), ball: [0.7, 0.3, 0.1], lights: { key: key(0.75), above: fromAbove(0.25) } });
    const [final, white, black] = drawn(gpu(), out, [finalCall(out, doc, { size: SIZE }, { samples: 1024 }), realtimeCall(out, doc, { size: SIZE, ground: WHITE }), realtimeCall(out, doc, { size: SIZE, ground: BLACK })]);
    const traced = pictureOf(out, frameOf(final!, 'the final'), SIZE, 'the final');
    const live = liftedFrom(linearOf(out, frameOf(white!, 'the real-time frame on white'), SIZE, 'the real-time frame on white'), linearOf(out, frameOf(black!, 'the real-time frame on black'), SIZE, 'the real-time frame on black'));
    mkdirSync(join(REPO, SHOTS), { recursive: true });
    const hashes = Object.fromEntries(Object.entries({ white: whitePage, ruled: ruledPage }).flatMap(([name, page]) => [
      [`${name}-page-traced.png`, pngOf((x, y) => over(page(x, y), traced(x, y)))] as const,
      [`${name}-page-real-time.png`, pngOf((x, y) => overLifted(page(x, y), live(x, y)))] as const,
    ]).map(([name, png]) => { writeFileSync(join(REPO, SHOTS, name), png); return [name, sha256(png)]; }));
    const listed = Object.entries(hashes).map(([name, hash]) => `  ${SHOTS}/${name}  ${hash}`).join('\n');
    console.log(`${AC[7]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(join(REPO, TASTE))) inconclusive(`no taste call is recorded: judge\n${listed}\nand record the answer in ${TASTE}`);
    const call = JSON.parse(readFileSync(join(REPO, TASTE), 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and the criterion').toEqual([2774, '#2774.ba8cc04f']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    const other = [...new Set([...Object.keys(hashes), ...Object.keys(recorded)])].filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.join(', ')}`);
    expect(call['verdict'], `the taste call by ${String(call['who'])} at ${String(call['when'])}`).toBe('looks_right');
  }, TIMEOUT);
});
