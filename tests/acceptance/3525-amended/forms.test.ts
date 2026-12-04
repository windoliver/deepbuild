import { describe, expect, it } from 'vitest';
import { MODEL, MODEL_FILE_HASHES } from './library.ts';
import { callEveryForm, openWorld, proof } from './world.ts';

describe('#3525.0c68e8b9 Each form `deep_kinds`\' schema takes is called on a fixture hub with a library source that serves one model. After the calls the record holds no new asset, ask, job, evidence or revision, and no process was started. The store holds no new file except bytes cached under their own hash: the thumbnails a search keeps (#1731) and the shipped packs a first lookup installs. A planted `deep_kinds` that still takes `fetch` fails, naming the asset it brought in', () => {
  it('#3525.0c68e8b9 every form deep_kinds lists leaves the record, the store and the process tree as they were, but for thumbnails and shipped packs cached under their own hash', async () => {
    const w = await openWorld();
    const run = await callEveryForm(w);
    proof('forms.json', { ...run, library_requests: w.library.log });
    expect(run.calls.length, `every form deep_kinds lists was called: ${run.ops.join(', ')}`).toBe(run.ops.length);
    expect(run.failures, `deep_kinds' forms ${run.ops.join(', ')} changed something: ${JSON.stringify(run.calls)}`).toEqual([]);
  }, 900_000); // deadline: a hub start, a fill install and a dozen lookups; 15 minutes bound a busy machine.

  it('#3525.0c68e8b9 a planted deep_kinds that still takes fetch fails, naming the asset it brought in', async () => {
    const w = await openWorld('planted deep mcp whose deep_kinds still takes fetch');
    const run = await callEveryForm(w);
    proof('forms-planted.json', { ...run, library_requests: w.library.log });
    expect(run.ops, 'the planted deep_kinds lists fetch').toContain('fetch');
    const gltf = [...MODEL_FILE_HASHES].find(([, path]) => path.endsWith('.gltf'))![0];
    const naming = run.failures.filter((f) => f.includes(MODEL) && f.includes(gltf));
    expect(naming.length, `the same check fails the plant, naming model ${MODEL} (${gltf}) it brought in: ${JSON.stringify(run.failures)}`).toBeGreaterThan(0);
  }, 900_000); // deadline: a hub start, a fill install and a dozen lookups; 15 minutes bound a busy machine.
});
