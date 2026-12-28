import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkerWall, gridPanels, stainedFloor } from './fixtures.ts';
import { AC, REPO, TIMEOUT, finalCall, finalPng, inconclusive, realtimeCall, runTraced, sha256, useDir, useGpu, type JsonValue } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '2773');
const TASTE = join(REPO, 'tests', 'acceptance', '2773', 'TASTE.json');

describe(`${AC[10]} the pictures of the checker wall, the grid lines near and far and the patterned shadow, and the one taste call on them`, () => {
  it(`${AC[10]} the run writes each in real time and as a final from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    const out = dir();
    const scenes = [['checker-wall', checkerWall(out, 4)], ['grid-lines', gridPanels(out, 4)], ['patterned-shadow', stainedFloor(out, 2)]] as const;
    const shots = scenes.flatMap(([name, drawn]) => [{ name: `${name}-realtime.png`, call: realtimeCall(drawn) }, { name: `${name}-final.png`, call: finalCall(drawn, { samples: 64 }) }]);
    const replies = runTraced(gpu(), out, shots.map((s) => s.call));
    mkdirSync(SHOTS, { recursive: true });
    const hashes = Object.fromEntries(shots.map(({ name }, k) => {
      const png = finalPng(out, replies[k]!, name);
      writeFileSync(join(SHOTS, name), png);
      return [name, sha256(png)];
    }));
    const listed = Object.entries(hashes).map(([name, hash]) => `  docs/evidence/2773/${name}  ${hash}`).join('\n');
    console.log(`${AC[10]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/2773/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and the criterion').toEqual([2773, '#2773.69c687be']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the six pictures').toEqual(Object.keys(hashes).sort());
    const other = Object.keys(hashes).filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.join(', ')}`);
    expect(call['verdict'], `the taste call by ${String(call['who'])} at ${String(call['when'])}`).toBe('looks_right');
  }, TIMEOUT);
});
