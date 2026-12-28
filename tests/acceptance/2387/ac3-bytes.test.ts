import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { counted, job, openHub, outputsOf, receiptOf, statusOf, toolsOf, type Hub } from '../3569/helpers.ts';
import { runTool, sha256 } from '../195/jobs/fixtures.ts';
import { inconclusive, jobTool, namesNumber } from '../195/jobs/helpers.ts';
import { FIRST, GONE, KIND, NAMES, packJob, pngOf } from './fixtures.ts';
import { AC, TIMEOUT, packs, show } from './helpers.ts';

const OTHER = 'x64-linux';
const EXPORT_ENV = 'DEEP_2387_X64_LINUX_EXPORT';
const PROOF = join(tmpdir(), 'deep-2387-proof');

describe(`${AC[3]} the four packs' bytes, hashes and the cells a size holds`, () => {
  it(`${AC[3]} each index's atlas is its image's hash and its kept the hash of the index it kept`, async () => {
    const four = await packs(4);
    const off = four.flatMap((p, i) => {
      const out: string[] = [];
      if (p.index.atlas !== sha256(p.atlasPng)) out.push(`pack ${i + 1}: atlas is ${show(p.index.atlas)}, not its image's hash ${sha256(p.atlasPng)}`);
      const kept = i === 0 ? undefined : sha256(four[i - 1]!.indexBytes);
      if ((p.index.kept ?? undefined) !== kept) out.push(`pack ${i + 1}: kept is ${show(p.index.kept)}, not ${kept ?? 'absent, since it kept no index'}`);
      return out;
    });
    expect(off, 'each index records its atlas, and with keep the index it kept, by hash').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} ten sprites of 16 px with padding 1 and size 64, which holds 9 cells, are refused, naming 10 and 9`, async () => {
    const t = await jobTool(KIND);
    const ten = packJob(FIRST.slice(0, 10), undefined, [16, 16], 64);
    const r = runTool(t, ten.params, ten.inputs);
    expect(r.status, `the ${KIND} tool answers: ${r.stderr}`).toBe(0);
    expect(typeof r.refused, `the pack is refused, not packed: ${show(Object.keys(r.outputs))}`).toBe('string');
    expect([namesNumber(r.refused!, 10), namesNumber(r.refused!, 9)], `the refusal names the count, 10, and the room, 9: ${r.refused}`).toEqual([true, true]);
  }, TIMEOUT);

  it(`${AC[3]} through deep_job each of the four packs reruns as a cache hit, and each gives the same atlas and index bytes on macOS arm64 and Linux x86_64`, async () => {
    const four = await packs(4);
    const hub = await openHub();
    expect(typeof hub === 'string' ? hub : '', 'a hub with packages/jobs/asset-tools installed').toBe('');
    const w = (hub as Hub).w;
    const tools = await toolsOf(w, KIND);
    expect(typeof tools === 'string' ? tools : '', `deep_job lists the kind ${KIND}`).toBe('');
    const tool = String((tools as { tool?: string }[])[0]?.tool);
    mkdirSync(join(w.tmp, 'tiles'), { recursive: true });
    mkdirSync(join(PROOF, 'tiles'), { recursive: true });
    const mine: { atlas: string; index: string }[] = [];
    for (const [i, p] of four.entries()) {
      const n = (i + 1) as 1 | 2 | 3 | 4;
      const inputs = [...NAMES[n]].reverse().map((name) => { const path = join(w.tmp, 'tiles', `${name}.png`); writeFileSync(path, pngOf(name)); return { name: 'tiles', path }; });
      if (i > 0) { const path = join(w.tmp, `index-${i}.json`); writeFileSync(path, four[i - 1]!.indexBytes); inputs.push({ name: 'keep', path }); }
      const ask = { op: 'run', kind: KIND, tool, params: JSON.stringify(p.job.params), inputs };
      const first = await counted(w, () => job(w, ask));
      expect(statusOf(first.outcome), `pack ${n}: the first run is done: ${first.outcome.text.slice(0, 1500)}`).toBe('done');
      const again = await counted(w, () => job(w, ask));
      expect(statusOf(again.outcome), `pack ${n}: the rerun is done: ${again.outcome.text.slice(0, 1500)}`).toBe('done');
      const [a, b] = [receiptOf(first.outcome), receiptOf(again.outcome)];
      expect([a['cache'], b['cache']], `pack ${n}: the first run misses and the rerun hits: ${show(b)}`).toEqual(['miss', 'hit']);
      expect(again.started, `pack ${n}: the cache hit starts no tool`).toBe(0);
      const own = { atlas: sha256(p.atlasPng), index: sha256(p.indexBytes) };
      expect(outputsOf(first.outcome), `pack ${n}: the hub's run stores the tool's own bytes`).toEqual(own);
      expect(outputsOf(again.outcome), `pack ${n}: the rerun answers the stored outputs`).toEqual(own);
      mine.push(own);
      writeFileSync(join(PROOF, `pack-${n}.params.json`), `${JSON.stringify(p.job.params)}\n`);
      if (i > 0) writeFileSync(join(PROOF, `pack-${n}.keep.json`), four[i - 1]!.indexBytes);
    }
    for (const name of NAMES[4].concat([GONE])) writeFileSync(join(PROOF, 'tiles', `${name}.png`), pngOf(name));
    const q = (await jobTool(KIND)).qualification;
    expect([q['same_bytes'], Array.isArray(q['triples']) && q['triples'].includes('arm64-darwin') && q['triples'].includes(OTHER)], `the ${KIND} tool claims the same bytes on arm64-darwin and ${OTHER}: ${show(q)}`).toEqual([true, true]);
    const folder = process.env[EXPORT_ENV];
    if (!folder || !existsSync(join(folder, 'jobs.json'))) inconclusive(`no ${OTHER} bytes to read: ${EXPORT_ENV} names no \`deep job export\` folder made on Linux x86_64 from the four jobs in ${PROOF}`);
    const jobs = JSON.parse(readFileSync(join(folder!, 'jobs.json'), 'utf8')) as { outputs?: { kind?: string; triple?: string; outputs?: Record<string, string> }[] };
    const theirs = (jobs.outputs ?? []).filter((o) => o.kind === KIND && o.triple === OTHER).map((o) => o.outputs ?? {});
    const missing = mine.flatMap((m, i) => (theirs.some((o) => o['atlas'] === m.atlas && o['index'] === m.index) ? [] : [`pack ${i + 1}: no ${OTHER} output holds atlas ${m.atlas} and index ${m.index}`]));
    expect(missing, `each pack's atlas and index bytes are the same on ${OTHER}: ${show(theirs)}`).toEqual([]);
  }, TIMEOUT);
});
