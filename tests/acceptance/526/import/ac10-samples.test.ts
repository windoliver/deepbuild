import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, readGltf, useDir, useGpu, type JsonObject } from '../../423/helpers.ts';
import { runGpu } from '../../435/import/helpers.ts';
import { SAMPLES, layOut, type Laid, type Model } from '../../125/probe-redraft-b/helpers.ts';
import {
  AC, TIMEOUT, admitted, animationNames, assetDoc, bonesOf, committed, evaluationCall, matrixOf, probeEach, putFile, rowsOf, valueOf,
} from './helpers.ts';
import { channelsOf, largestGap, spanOf, worldsAt } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const MODELS = ['RiggedSimple', 'RiggedFigure', 'CesiumMan', 'Fox', 'SimpleSkin', 'RecursiveSkeletons', 'InterpolationTest'];
const ITEM = 'model';
const TIMES = 20;
const TOLERANCE = 1e-5;
const FPS = [10, 12, 14, 15, 16, 18, 20, 21, 24, 25, 28, 30, 32, 35, 36, 40, 42, 45, 48, 50, 56, 60];

const licenseOf = (m: Model): JsonObject => (m.licenses.includes('CC-BY-4.0')
  ? { id: 'CC-BY-4.0', terms: 'https://creativecommons.org/licenses/by/4.0/legalcode', shareable: true, credit: `${m.name}: Khronos glTF Sample Assets, CC BY 4.0` }
  : { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: `${m.name}: Khronos glTF Sample Assets, CC0 1.0` });

function byHash(l: Laid, out: string): { assets: Record<string, string>; uris?: Record<string, Record<string, string>> } {
  const assets: Record<string, string> = { [l.sha]: l.path };
  if (l.beside.size === 0) return { assets };
  const uris: Record<string, string> = {};
  for (const [uri, bytes] of l.beside) { const f = putFile(out, bytes); assets[f.sha] = f.path; uris[uri] = f.sha; }
  return { assets, uris: { [l.sha]: uris } };
}

interface Plan { model: string; animation: string; check: (row: JsonObject) => string[] }

describe(`${AC[10]} the Khronos skinned and interpolation samples, fetched by hash and never committed, import and play`, () => {
  it(`${AC[10]} ${MODELS.join(', ')} import, and every animation of each plays with each joint and keyed node at ${TIMES} sampled times within ${TOLERANCE} of the f64 reference`, async () => {
    const out = dir();
    const models = MODELS.map((name) => SAMPLES.models.find((m) => m.name === name)!);
    const laid = await Promise.all(models.map((m) => layOut(m, join(out, m.name))));
    const failures: string[] = [];
    for (const l of laid) for (const b of [l.bytes, ...l.beside.values()]) if (committed(b)) failures.push(`${l.model.name}: a file of it is committed to the repository`);
    const entries = probeEach(gpu(), out, laid.map((l) => ({ sha: l.sha, path: l.path })));
    for (const [i, l] of laid.entries()) failures.push(...admitted(entries[i]!, l.model.name));
    none(failures, 'the samples are fetched, never committed, and import');

    const plans: Plan[] = [];
    const calls: JsonObject[] = [];
    for (const [i, l] of laid.entries()) {
      const g = readGltf(l.bytes, Object.fromEntries(l.beside));
      const ids = new Map(bonesOf(entries[i]!, l.model.name).map((b) => [b.node, b.id]));
      const names = animationNames(entries[i]!, l.model.name);
      const joints = ((g.json['skins'] as JsonObject[] | undefined) ?? []).flatMap((s) => s['joints'] as number[]);
      ((g.json['animations'] as JsonObject[] | undefined) ?? []).forEach((_, a) => {
        const channels = channelsOf(g, a);
        const span = spanOf(channels);
        const fps = FPS.find((f) => (TIMES + 1) / f <= span)!;
        const nodes = [...new Set([...joints, ...channels.map((c) => c.node)])].sort((x, y) => x - y);
        const doc = assetDoc(out, `${l.model.name}-${a}`, ITEM, l.sha, licenseOf(l.model), [0, 0, 0], [{ animation: names[a]!, span }]);
        const evaluate = nodes.map((n) => `items/${ITEM}#${ids.get(n) ?? `<no bone for node ${n}>`}/world`);
        calls.push(evaluationCall({ doc, fps, from: 1, frames: TIMES, evaluate, ...byHash(l, out) }));
        plans.push({
          model: l.model.name, animation: names[a]!,
          check: (row) => {
            const t = Number(row['frame']) / fps;
            const want = worldsAt(g, channels, t);
            return nodes.flatMap((n) => {
              const path = `items/${ITEM}#${ids.get(n)}/world`;
              const gap = largestGap(matrixOf(valueOf(row, path, `${l.model.name} ${names[a]}`), path), want.get(n)!);
              return gap <= TOLERANCE ? [] : [`${l.model.name}, animation ${names[a]}, t = ${t} s: ${ids.get(n)} (node ${n}) is ${gap} from the f64 reference`];
            });
          },
        });
      });
    }
    const { replies } = runGpu(gpu(), out, calls);
    const played = plans.flatMap((p, k) => {
      const rows = rowsOf(replies[k]!, `${p.model} playing ${p.animation}`);
      const missing = rows.length === TIMES ? [] : [`${p.model} playing ${p.animation}: ${rows.length} frames, not ${TIMES}`];
      const off = rows.flatMap((row) => p.check(row));
      return [...missing, ...off.slice(0, 12), ...(off.length > 12 ? [`${p.model} playing ${p.animation}: ${off.length - 12} more bone readings off`] : [])];
    });
    none(played, `the samples' bones at ${TIMES} sampled times against the f64 reference`);
  }, TIMEOUT);
});
