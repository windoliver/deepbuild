import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { TIMEOUT, brief, counted, job, openHub, outputsOf, receiptOf, statusOf, stored, toolsOf, type Hub } from '../3569/helpers.ts';
import { ID, NAMES, packJob, sha256 } from './helpers.ts';

async function packThroughHub(hub: Hub, tool: string, paths: string[]) {
  const { params } = packJob();
  return counted(hub.w, () => job(hub.w, { op: 'run', kind: 'atlas.pack', tool, params: JSON.stringify(params), inputs: paths.map((path) => ({ name: 'tiles', sha256: null, path })) }));
}

it(`${ID} atlas.pack through a real hub's deep_job writes an index naming its atlas's hash, and a rerun is a cache hit that starts no process`, async () => {
  const hub = await openHub();
  if (typeof hub === 'string') throw Error(hub);
  const tools = await toolsOf(hub.w, 'atlas.pack');
  if (typeof tools === 'string') throw Error(tools);
  expect(tools.map((t) => t.tool)).toEqual(['deep-atlas@1.0.0']);
  const { tiles } = packJob();
  const paths = tiles.map((png, k) => {
    const path = join(hub.w.tmp, `${NAMES[k]}.png`);
    writeFileSync(path, png);
    return path;
  });

  const once = await packThroughHub(hub, 'deep-atlas@1.0.0', paths);
  expect(statusOf(once.outcome), brief(once)).toBe('done');
  expect([receiptOf(once.outcome).cache, once.started >= 1], brief(once)).toEqual(['miss', true]);
  const outputs = outputsOf(once.outcome);
  const index = stored(hub, outputs['index']!);
  expect(index, brief(once)).not.toBeNull();
  expect(JSON.parse(index!.toString('utf8')).atlas).toBe(outputs['atlas']);
  expect(sha256(stored(hub, outputs['atlas']!)!)).toBe(outputs['atlas']);

  const rerun = await packThroughHub(hub, 'deep-atlas@1.0.0', paths);
  expect({ status: statusOf(rerun.outcome), cache: receiptOf(rerun.outcome).cache, key: receiptOf(rerun.outcome).key, started: rerun.started, outputs: outputsOf(rerun.outcome) }, brief(rerun))
    .toEqual({ status: 'done', cache: 'hit', key: receiptOf(once.outcome).key, started: 0, outputs });
}, TIMEOUT);
