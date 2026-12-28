import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { openEvidenceStore } from '@deepbuild/evidence';
import { packageDigest } from '../src/index.js';
import { cleanup, openCore, openHost, passing } from './package.js';

afterAll(cleanup);

const FOLDER = fileURLToPath(new URL('../../jobs/asset-tools/', import.meta.url));
const PNG: string = new URL('../../jobs/asset-tools/pixel/png.mjs', import.meta.url).href;
const [DARK, LIGHT] = [[0x3d, 0x6b, 0x34, 255], [0x74, 0xa8, 0x4a, 255]];

it('tiles.seams fails a shaded tile through the host, and the evidence it cites is in the store', async () => {
  const core = await openCore();
  const { dir, asks } = core;
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: Date.now });
  const h = await openHost(core, { asks, evidence, release: [{ id: 'deepbuild/asset-tools', version: '1.0.0', digest: packageDigest(FOLDER) }] });
  const p = await passing(h, { from: FOLDER, builtBy: null });
  const load = await h.load(p);
  expect(load.status === 'loaded' && load.place).toBe('hub');

  const atlasData = new Uint8Array(18 * 18 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) atlasData.set(y < x ? LIGHT : DARK, ((y + 1) * 18 + x + 1) * 4);
  const { encodeRgba } = (await import(PNG)) as { encodeRgba: (w: number, h: number, data: Uint8Array) => Uint8Array };
  const atlas = encodeRgba(18, 18, atlasData);
  const index = Buffer.from(JSON.stringify({ shaded: 0 }));
  const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
  const spec = {
    kind: 'tiles.seams', runner: 'deepbuild/asset-tools', inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: {},
    job: { params: { atlas: sha(atlas), index: sha(index), bases: ['shaded'], wrap: 'both', cell: [16, 16], padding: 1 }, inputs: { atlas: Buffer.from(atlas).toString('base64'), index: index.toString('base64') } },
  };
  const judged = await h.judgeCheck('tiles.seams', spec as never, { checkout: dir, deadline: 60_000 });
  expect([judged.verdict, judged.cause]).toEqual(['FAIL', 'its run ended failed']);
  expect(judged.result.failures.map((f) => f.message.split(':')[0])).toEqual(['tiles.seam', 'tiles.seam']);
  expect(judged.result.evidence).toHaveLength(1);
  const stored = await evidence.read(judged.result.evidence[0]!);
  expect(sha(stored)).toBe(judged.result.evidence[0]);
}, 120_000);
