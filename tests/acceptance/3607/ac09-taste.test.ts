import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { inconclusive } from '../405/helpers.ts';
import { REPO, getEvidence, obj, presented, snapshotOf, useTemp, type JsonObject, type JsonValue } from '../535/helpers.ts';
import { AC, BOARD, BOARD_PARAMS, LAMP, LAMP_PARAMS, STAIR, STAIR_PARAMS, docId, documentOf, evalAt, showOf, showRun, type Fix } from './helpers.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '3607');
const TASTE = join(HERE, 'TASTE.json');
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const SHOWN: [string, Fix, JsonObject, { open: number; closed: number }][] = [
  ['lamp', LAMP, LAMP_PARAMS, { open: 10, closed: 40 }],
  ['board', BOARD, BOARD_PARAMS, { open: 60, closed: 10 }],
  ['stair', STAIR, STAIR_PARAMS, { open: 35, closed: 10 }],
];

describe(`${AC[9]} the pictures of the three diagrams and the one taste call on them`, () => {
  it(`${AC[9]} the check run takes screenshots of the lamp, the board and the stair light, each open and closed, from the canvas's own frames; one recorded taste call on exactly those passes, and with none the run is INCONCLUSIVE, never PASS`, () => {
    const evidence = temp();
    const docs = SHOWN.map((_, i) => docId(90 + i));
    const replies = showRun(evidence, docs, SHOWN.flatMap(([, fix, params, k], i) => [
      showOf(docs[i]!, documentOf(fix, evidence, params)), evalAt(docs[i]!, fix, k.open, [], { pixels: true }), evalAt(docs[i]!, fix, k.closed, [], { pixels: true }),
    ]), 'the three diagrams, open and closed');
    const files: Record<string, Buffer> = {};
    SHOWN.forEach(([name], i) => {
      presented(replies[3 * i]!, `the ${name}`);
      files[`${name}-open.png`] = getEvidence(evidence, snapshotOf(replies[3 * i + 1]!, `the ${name}, open`), `the ${name}, open`);
      files[`${name}-closed.png`] = getEvidence(evidence, snapshotOf(replies[3 * i + 2]!, `the ${name}, closed`), `the ${name}, closed`);
      expect(sha256(files[`${name}-open.png`]!), `the ${name} draws differently open and closed`).not.toBe(sha256(files[`${name}-closed.png`]!));
    });
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
    const listed = Object.entries(hashes).map(([name, sha]) => `  target/acceptance/3607/${name}  ${sha}`).join('\n');
    console.log(`${AC[9]}: written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the call in tests/acceptance/3607/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([3607, AC[9]]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    const other = [...new Set([...Object.keys(recorded), ...Object.keys(hashes)])].filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other bytes than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name] ?? 'nothing')}, drawn ${hashes[name] ?? 'nothing'}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
