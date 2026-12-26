import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FURNACE_SIZE, PRISM_SIZE, diffuseFurnaceDoc, prismDoc, productDoc } from './fixtures.ts';
import {
  AC, REPO, TIMEOUT, finalCall, finalPng, frameAt, framesOf, inconclusive, realtimeCall, runFinals, sha256, sub, uniformHdr, useDir, useGpu, writeJson,
  type JsonValue, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '178');
const TASTE = join(REPO, 'tests', 'acceptance', '178', 'TASTE.json');
const PRODUCT: Size = [960, 540];
const NAMES = ['product-final.png', 'product-realtime.png', 'white-furnace.png', 'glass-prism.png'];

describe(`${AC[20]} the pictures and the one taste call on them`, () => {
  it(`${AC[20]} the run writes a path-traced final beside its real-time frame, the white furnace and the glass prism from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    const out = dir(); const env = uniformHdr(out); const assets = { [env.sha]: env.path };
    const product = writeJson(out, 'product', productDoc(env.sha, PRODUCT));
    const replies = runFinals(gpu(), out, [
      finalCall(product, { path: { samples: 1024 }, size: PRODUCT, from: 150, frames: 1, targets: ['final'], store: sub(out, 'store-product'), assets }),
      realtimeCall(product, { size: PRODUCT, from: 150, frames: 1, targets: ['final'], assets }),
      finalCall(writeJson(out, 'furnace', diffuseFurnaceDoc(env.sha)), { path: { samples: 1024 }, size: FURNACE_SIZE, targets: ['final'], store: sub(out, 'store-furnace'), assets }),
      finalCall(writeJson(out, 'prism', prismDoc()), { path: { samples: 1024 }, size: PRISM_SIZE, targets: ['final'], store: sub(out, 'store-prism') }),
    ]);
    const what = ['the product final', 'the product in real time', 'the white furnace', 'the glass prism'];
    const frames = [150, 150, 0, 0];
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, k) => {
      const png = finalPng(out, frameAt(framesOf(replies[k]!, what[k]!), frames[k]!, what[k]!), what[k]!);
      writeFileSync(join(SHOTS, name), png); hashes[name] = sha256(png);
    });
    const listed = NAMES.map((n) => `  docs/evidence/178/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[20]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/178/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(178);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#178.027ba4ac');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
