import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TRIPLE } from '../195/jobs/fixtures.ts';
import { TIMEOUT, inconclusive, jobTool } from '../195/jobs/helpers.ts';
import { KIND, hashesOf, packFourTimes, show, writePackFolders } from './packs.ts';

const HERE = 'arm64-darwin';
const OTHER = 'arm64-linux';
const EXPORT_ENV = 'DEEP_2387_ARM64_LINUX_EXPORT';
const PROOF = join(tmpdir(), 'deep-2387-proof');

describe('#2387.39df8a17 the same bytes on macOS arm64 and Linux arm64', () => {
  it('#2387.39df8a17 the atlas.pack tool claims the same bytes on macOS arm64 and Linux arm64, and the four packs\' atlas and index bytes here are those a Linux arm64 hub\'s deep job export holds', async () => {
    const q = (await jobTool(KIND)).qualification;
    expect(q['same_bytes'], `the ${KIND} tool claims the same bytes on every triple it names: ${show(q)}`).toBe(true);
    expect(q['triples'], `its claim names macOS arm64 and Linux arm64: ${show(q)}`).toEqual(expect.arrayContaining([HERE, OTHER]));
    const packs = await packFourTimes();
    writePackFolders(PROOF, packs);
    const mine = packs.map(hashesOf);
    if (TRIPLE !== HERE) inconclusive(`this run is on ${TRIPLE}, not ${HERE}, so it holds no macOS arm64 bytes to compare`);
    const folder = process.env[EXPORT_ENV];
    if (!folder || !existsSync(join(folder, 'jobs.json'))) inconclusive(`no ${OTHER} bytes to read: ${EXPORT_ENV} names no \`deep job export\` folder made on Linux arm64 after running the four packs in ${PROOF} in order`);
    const jobs = JSON.parse(readFileSync(join(folder!, 'jobs.json'), 'utf8')) as { outputs?: { kind?: string; triple?: string; outputs?: Record<string, string> }[] };
    const theirs = (jobs.outputs ?? []).filter((o) => o.kind === KIND && o.triple === OTHER).map((o) => o.outputs ?? {});
    const unmatched = mine.map((m, k) => ({ pack: k + 1, ...m })).filter((m) => !theirs.some((o) => o['atlas'] === m.atlas && o['index'] === m.index));
    expect(unmatched, `every pack's atlas and index made here is an ${OTHER} ${KIND} output in the export: ${show(theirs, 3000)}`).toEqual([]);
  }, TIMEOUT);
});
