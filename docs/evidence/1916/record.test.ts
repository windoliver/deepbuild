import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { chestDocument, chestGlb } from '../../../tests/acceptance/1914/fixtures.ts';
import * as h from '../../../tests/acceptance/1916/helpers.ts';

type Step = { cmd: string; out: string[]; verdict: string };
const steps: Step[] = [];
const outputs: Record<string, Record<string, string>> = {};
const reruns: Record<string, { status: string; cache: string; started: number; same: boolean }> = {};
const blocked: Record<string, h.Line> = {};
const FIXTURES = join(h.REPO, 'packages/jobs/asset-tools/fixtures');
const fixture = (name: string) => readFileSync(join(FIXTURES, name));
const cacheOf = (r: h.JobRun) => String((r.outcome.value.receipt as h.Line | undefined)?.cache ?? r.outcome.value.cache ?? '');
const hashes = (r: h.JobRun) => Object.entries(r.outputs).map(([n, s]) => `${n}=${s.slice(0, 12)}`).join('  ');
const byHash = (name: string, sha: string): h.Input => ({ name, sha256: sha });

async function job(w: h.World, kind: string, tool: string, params: h.Line, inputs: h.Input[]): Promise<h.JobRun> {
  const first = await h.runJob(w, kind, tool, params, inputs);
  if (first.status !== 'done') throw Error(h.brief(first));
  outputs[kind] = first.outputs;
  const again = await h.runJob(w, kind, tool, params, inputs);
  const same = JSON.stringify(again.outputs) === JSON.stringify(first.outputs);
  reruns[kind] = { status: again.status, cache: cacheOf(again), started: again.started, same };
  steps.push({
    cmd: `deep_job {op: "run", kind: "${kind}", tool: "${tool}"}  ×2`,
    out: [
      `run 1  status ${first.status}  cache ${cacheOf(first)}  processes ${first.started}`,
      `run 2  status ${again.status}  cache ${cacheOf(again)}  processes ${again.started}  same hashes ${same}`,
      hashes(first),
    ],
    verdict: '',
  });
  return first;
}

it('records the chest\'s job set on a real hub', async () => {
  const w = await h.worldWith('record', [h.UNWRAP, h.BAKE, h.ENGINE, h.ASSET_TOOLS]);
  const kinds = await h.listed(w);
  steps.push({
    cmd: 'deep install packages/jobs/{unwrap,bake,engine,asset-tools}  →  deep_job {op: "list"}',
    out: kinds.filter((k) => [...h.SET_KINDS, ...h.OUTSIDE_KINDS].includes(k.kind as never))
      .map((k) => `${k.kind.padEnd(16)} ${k.plugin.padEnd(22)} ${k.tools.map((t) => t.tool).join(', ') || '(no tool: needs a private runner)'}`),
    verdict: '',
  });

  const glb = h.writeInput(w, 'chest.glb', chestGlb());
  const doc = h.writeInput(w, 'chest-document.json', Buffer.from(JSON.stringify(chestDocument())));
  const unwrap = await job(w, 'unwrap', 'xatlas@1.0.0', { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 }, [{ name: 'mesh', path: glb.path }]);
  const mesh = unwrap.outputs.mesh!;
  const bake = await job(w, 'bake', 'deep-bake@1.0.0', { from: 'document', mode: 'atlas', maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], size: 1024, uv: 'uv1', padding: 16 }, [{ name: 'document', path: doc.path }, byHash('mesh', mesh)]);
  const pack = await job(w, 'pack', 'deep-pack@1.0.0', { orm: { r: 1, g: 'roughness', b: 'metallic' } }, [byHash('roughness', bake.outputs.roughness!), byHash('metallic', bake.outputs.metallic!)]);
  await job(w, 'texture.encode', 'ktx@4.4.2', {}, [byHash('base_color', bake.outputs.base_color!), byHash('emission', bake.outputs.emission!), byHash('normal', bake.outputs.normal!), byHash('orm', pack.outputs.orm!)]);
  const tangents = await job(w, 'tangents', 'mikktspace@1.0.0', { uv: 'uv1' }, [byHash('mesh', mesh)]);
  await job(w, 'simplify', 'meshoptimizer@1.3.0', { levels: [{ ratio: 1, max_triangles: 1600 }, { ratio: 1, max_triangles: 500 }] }, [byHash('mesh', tangents.outputs.mesh!)]);
  await job(w, 'compress', 'gltfpack@1.3.0', {}, [byHash('mesh', tangents.outputs.mesh!)]);
  const lShape = h.writeInput(w, 'l-shape.glb', fixture('l-shape.glb'));
  await job(w, 'convex', 'coacd-wasm@1.0.11', { max_hulls: 8, max_points: 32, threshold: 0.05 }, [{ name: 'mesh', path: lShape.path }]);
  await job(w, 'impostor', 'impostor-ring@1.0.0', { views: 16, size: 2048, maps: ['base_color'] }, [{ name: 'mesh', path: lShape.path }]);
  const walker = h.writeInput(w, 'walker.glb', fixture('walker.glb'));
  const small = h.writeInput(w, 'small.glb', fixture('small.glb'));
  const walkerMap = (await job(w, 'bone_map', 'humanoid-map@1.0.0', { profiles: ['humanoid'], require: [] }, [{ name: 'mesh', path: walker.path }])).outputs.bone_map!;
  const smallMap = (await h.runJob(w, 'bone_map', 'humanoid-map@1.0.0', { profiles: ['humanoid'], require: [] }, [{ name: 'mesh', path: small.path }])).outputs.bone_map!;
  const retarget = await h.runJob(w, 'retarget', 'deep-retarget@1.0.0', { from: { asset: walker.sha, animation: 'walk' }, to: small.sha, profile: 'humanoid' }, [{ name: 'from', path: walker.path }, { name: 'to', path: small.path }, byHash('from_map', walkerMap), byHash('to_map', smallMap)]);
  steps.push({ cmd: 'deep_job {op: "run", kind: "retarget", tool: "deep-retarget@1.0.0"}', out: [`status ${retarget.status}  processes ${retarget.started}`, String(retarget.outcome.value.reason ?? '')], verdict: 'as built in #1915: its output checks animation.loop, contacts and limits are the loop module\'s, which no package registers yet, so nothing is kept' });

  for (const [kind, tool, params, inputs] of [
    ['convert', 'outside-convert@1.0.0', { from: 'gltf', to: 'fbx' }, [byHash('file', mesh)]],
    ['preview', 'outside-preview@1.0.0', { seconds: 2, size: [640, 360], frame_rate: 30, camera: 'turntable' }, [byHash('scene', mesh)]],
    ['bake.occlusion', 'outside-occlusion@1.0.0', { size: 1024, samples: 128 }, [byHash('mesh', mesh)]],
  ] as const) {
    const r = await h.runJob(w, kind, tool, params, [...inputs]);
    blocked[kind] = r.outcome.value;
    steps.push({ cmd: `deep_job {op: "run", kind: "${kind}", tool: "${tool}"}  (no private runner on this Mac)`, out: [`status ${r.status}  processes ${r.started}`, r.outcome.text.slice(0, 600)], verdict: '' });
  }

  const redact = (s: string) => s.replace(/\/(?:private\/)?(?:var\/folders|tmp)\/[^\s"']*/g, '…').replace(/\/Users\/[^/\s"']+/g, '~');
  writeFileSync(new URL('./chain.json', import.meta.url), redact(`${JSON.stringify({ outputs, reruns, blocked }, null, 1)}\n`));
  writeFileSync(new URL('./steps.json', import.meta.url), redact(`${JSON.stringify(steps, null, 1)}\n`));
}, 1_800_000);
