import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { counted, job, openHub, outputsOf, receiptOf, statusOf, toolsOf, type Hub } from '../3569/helpers.ts';
import { TIMEOUT } from '../195/jobs/helpers.ts';
import { KIND, hashesOf, packFourTimes, pngOf, show } from './packs.ts';

describe('#2387.39df8a17 a rerun of each pack is a cache hit', () => {
  it('#2387.39df8a17 each of the four packs run twice through deep_job: the rerun is a cache hit with the first run\'s key that starts no tool, and both answer the atlas and index bytes the tool writes', async () => {
    const packs = await packFourTimes();
    const hub = await openHub();
    expect(typeof hub === 'string' ? hub : '', 'a hub with packages/jobs/asset-tools installed').toBe('');
    const w = (hub as Hub).w;
    const tools = await toolsOf(w, KIND);
    expect(typeof tools === 'string' ? tools : '', `deep_job lists the kind ${KIND}`).toBe('');
    const tool = String((tools as { tool?: string }[])[0]?.tool);
    const seen: { pack: number; cache: unknown[]; sameKey: boolean; started: number[]; outputs: unknown[] }[] = [];
    for (const [k, p] of packs.entries()) {
      const dir = join(w.tmp, `pack-${k + 1}`);
      mkdirSync(join(dir, 'tiles'), { recursive: true });
      const inputs = p.pack.names.map((n) => { const path = join(dir, 'tiles', `${n}.png`); writeFileSync(path, pngOf(n)); return { name: 'tiles', path }; });
      if (p.pack.keep) { const path = join(dir, 'keep.json'); writeFileSync(path, p.pack.keep); inputs.push({ name: 'keep', path }); }
      const ask = { op: 'run', kind: KIND, tool, params: JSON.stringify(p.pack.params), inputs };
      const first = await counted(w, () => job(w, ask));
      expect(statusOf(first.outcome), `pack ${k + 1}'s first run is done: ${first.outcome.text.slice(0, 1500)}`).toBe('done');
      const again = await counted(w, () => job(w, ask));
      expect(statusOf(again.outcome), `pack ${k + 1}'s rerun is done: ${again.outcome.text.slice(0, 1500)}`).toBe('done');
      const [a, b] = [receiptOf(first.outcome), receiptOf(again.outcome)];
      seen.push({ pack: k + 1, cache: [a['cache'], b['cache']], sameKey: a['key'] === b['key'], started: [Math.min(first.started, 1), again.started], outputs: [outputsOf(first.outcome), outputsOf(again.outcome)] });
    }
    const want = packs.map((p, k) => { const h = hashesOf(p); return { pack: k + 1, cache: ['miss', 'hit'], sameKey: true, started: [1, 0], outputs: [h, h] }; });
    expect(seen, `each first run misses and starts the tool, each rerun hits on the same key, starts nothing and answers the same bytes: ${show(seen, 4000)}`).toEqual(want);
  }, TIMEOUT);
});
