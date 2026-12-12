import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { baseColourImage, imageOf, readGlb, turnedToFaceZ, verticesTurned, withImage } from './glb.mjs';
import { decodePng, encodeRgba } from './png.mjs';
import { composite, regionMask, regionTriangles } from './edit.mjs';
import { offGrid, snapped } from './pixel.mjs';
import { keyFor } from './key.mjs';

const TOOL = 'gen-hosted@1.0.0';
const STAGE = { mesh: 'text-to-3d', texture: 'texture', rig: 'rig', animate: 'animate', drawing: 'draw' };
const descriptor = JSON.parse(readFileSync(new URL('../providers.json', import.meta.url), 'utf8'))[TOOL];

const answer = (value) => process.stdout.write(JSON.stringify(value));
const encoded = (outputs) => Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b).toString('base64')]));
const text = (value) => Buffer.from(JSON.stringify(value), 'utf8');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

class Stopped extends Error {
  constructor(reply) {
    super('stopped');
    this.reply = reply;
  }
}

function empty(kind, params, inputs) {
  if (kind === 'rig') return !inputs.mesh;
  if (kind === 'animate') return !inputs.mesh || params.motion?.action === '';
  return params.prompt === '';
}

function bodyOf(kind, params, inputs, key) {
  const own = { model: descriptor.model, params: params.params ?? {} };
  if (kind === 'mesh') return { ...own, prompt: params.prompt, images: inputs.image ?? [], targets: params.targets ?? null };
  if (kind === 'texture') return { ...own, prompt: params.prompt, mesh: inputs.mesh, ...(params.edit && { edit: { region: params.edit.region, padding: params.edit.padding ?? 4 } }) };
  if (kind === 'rig') return { ...own, mesh: inputs.mesh, height: params.height ?? null };
  if (kind === 'animate') return { ...own, mesh: inputs.mesh, ...motionOf(params) };
  return { ...own, prompt: params.prompt, frames: params.frames, size: params.size, alpha: params.alpha, key: key.color, ...(inputs.reference?.[0] && { reference: inputs.reference[0] }) };
}

async function reply(response, what) {
  const body = await response.text();
  let json;
  try { json = JSON.parse(body); } catch { json = undefined; }
  if (!response.ok) throw new Stopped({ failed: `the provider answered ${what} with ${response.status}${json?.error ? `: ${json.error}` : ''}` });
  if (json === undefined) throw new Stopped({ failed: `the provider answered ${what} with no JSON` });
  return json;
}

async function finished(base, task, plant) {
  for (;;) {
    const response = await fetch(`${base}/v1/tasks/${encodeURIComponent(task)}`);
    const state = await reply(response, `GET /v1/tasks/${task}`);
    if (Number.isFinite(state.progress)) process.stderr.write(`${JSON.stringify({ progress: { percent: Math.max(0, Math.min(100, state.progress)) } })}\n`);
    if (state.status === 'succeeded') return state;
    if (state.status === 'failed') throw new Stopped({ failed: `the provider's task ${task} failed: ${state.error ?? 'it gave no reason'}` });
    if (state.status === 'expired') throw new Stopped({ blocked: { task, reason: `the provider's task ${task} expired before it finished, and its result is gone` } });
    const after = Number(response.headers.get('retry-after'));
    const wait = plant === 'gen-polls-fast' ? 1000 : Math.max(5000, Number.isFinite(after) ? after * 1000 : 0);
    await sleep(wait);
  }
}

async function download(base, task, name, signed, plant) {
  const path = (url) => { const u = new URL(url); return `${u.pathname}${u.search}`; };
  let response = await fetch(`${base}${path(signed)}`);
  if (response.status === 403) {
    const again = await finished(base, task, plant);
    const fresh = again.result?.files?.[name];
    if (!fresh) throw new Stopped({ failed: `the provider's signed URL for ${name} lapsed, and its task ${task} no longer names ${name}` });
    response = await fetch(`${base}${path(fresh)}`);
  }
  if (!response.ok) throw new Stopped({ failed: `the provider answered the download of ${name} with ${response.status}` });
  return Buffer.from(await response.arrayBuffer());
}

const motionOf = ({ motion }) => ({ action: motion.action, duration: motion.duration, loop: motion.loop ?? false, root: motion.root ?? 'travel' });

function edited(sourceGlb, made, edit, plant) {
  const source = readGlb(sourceGlb);
  const base = baseColourImage(source.json);
  if (!base) throw new Stopped({ refused: 'the texture edit names a mesh with no base colour map to edit' });
  const before = decodePng(imageOf(source, base.image));
  const after = decodePng(made);
  if (after.width !== before.width || after.height !== before.height) throw new Stopped({ failed: `the provider's map is ${after.width} × ${after.height}, and the source's is ${before.width} × ${before.height}` });
  const mask = regionMask(regionTriangles(source, edit.region, base.texCoord), before.width, before.height, edit.padding ?? 4);
  const { out, region } = composite(before.data, after.data, mask);
  const map = encodeRgba(before.width, before.height, plant === 'gen-whole-map' ? after.data : out);
  return { mesh: withImage(sourceGlb, base.image, map), map, region: encodeRgba(before.width, before.height, region) };
}

function outputsOf(kind, params, inputs, files, plant) {
  if (kind === 'mesh') {
    const delivered = files.glb;
    const mesh = plant === 'gen-rotates-vertices' ? verticesTurned(delivered, descriptor.forward) : turnedToFaceZ(delivered, descriptor.forward);
    return { mesh, delivered };
  }
  if (kind === 'texture') {
    if (params.edit) return edited(Buffer.from(inputs.mesh, 'base64'), files.base_color, params.edit, plant);
    const glb = readGlb(files.glb);
    const base = baseColourImage(glb.json);
    return { mesh: files.glb, map: files.base_color ?? (base ? imageOf(glb, base.image) : Buffer.alloc(0)) };
  }
  if (kind === 'rig') return { mesh: files.glb };
  if (kind === 'animate') return { clip: files.glb };
  const frame = (i) => files[`frame_${i}`] ?? Buffer.alloc(0);
  return Object.fromEntries(Array.from({ length: params.frames }, (_, i) => [`frame.${i}`, frame(i)]));
}

const palettesOf = (inputs) => [inputs.palette ?? []].flat().map((b64) => Buffer.from(String(b64), 'base64'));

function onGrid(params, outputs, plant, palettes) {
  const snaps = Object.entries(outputs).map(([name, bytes], i) => {
    let made;
    try { made = snapped(bytes, params.size, params.pixel.palette, { frame: name, plant, palettes }); } catch (e) { throw new Stopped({ failed: `the provider's frame_${i} doesn't read as a PNG to snap to the grid: ${e.message}` }); }
    if (made.refused) throw new Stopped({ refused: made.refused });
    outputs[name] = made.bytes;
    return made;
  });
  const pixels = snaps.reduce((n, s) => n + s.pixels, 0);
  return {
    block: snaps[0].snap.block,
    support: Math.min(...snaps.map((s) => s.snap.support)),
    disagree: snaps.reduce((n, s) => n + s.snap.disagree * s.pixels, 0) / pixels,
  };
}

function madeBy(kind, params, tasks, signed, plant, key, snap) {
  const credits = descriptor.credits[kind];
  return {
    model: descriptor.model,
    prompt: kind === 'animate' ? params.motion.action : params.prompt ?? '',
    cost: { credits, usd: Math.round(credits * descriptor.credit_usd * 1e6) / 1e6 }, synthetic: true, tasks,
    ...(kind === 'mesh' && { forward: { delivered: descriptor.forward, now: '+z' } }),
    ...(kind === 'rig' && { forward: { delivered: '+z', now: '+z' } }),
    ...(kind === 'animate' && { action: motionOf(params) }),
    ...(key && { key }),
    ...(plant === 'gen-keeps-url' && { url: signed }),
    ...(snap && { snap }),
  };
}

export async function run(kind) {
  const { params, inputs, call } = JSON.parse(readFileSync(0, 'utf8'));
  if (empty(kind, params, inputs)) return answer({ outputs: encoded({ record: Buffer.from('{}') }) });
  const plant = call?.plant;
  try {
    if (kind === 'texture' && params.edit && ('faces' in params.edit.region) === ('material' in params.edit.region)) {
      throw new Stopped({ refused: 'edit.region names either faces or a material, and only one' });
    }
    if (kind === 'texture' && params.edit && params.edit.of !== sha256(Buffer.from(inputs.mesh, 'base64'))) {
      throw new Stopped({ refused: `edit.of names ${params.edit.of}, and the input mesh is ${sha256(Buffer.from(inputs.mesh, 'base64'))}` });
    }
    const grid = kind === 'drawing' && params.pixel ? offGrid(params, palettesOf(inputs)) : undefined;
    if (grid) throw new Stopped({ refused: grid });
    const key = kind === 'drawing' ? keyFor(params.key, inputs.reference?.[0] && Buffer.from(inputs.reference[0], 'base64'), plant) : undefined;
    if (key && !key.color) throw new Stopped({ blocked: { code: 'drawing.key', lean: key.lean, reason: 'every key clashes with the approved reference, so no ground is safe to ask on' } });
    if (plant === 'key-read-slow' && inputs.reference?.length) await sleep(60);
    const base = `http://${call.via ?? call.provider}`;
    const stage = STAGE[kind];
    const journal = (line) => appendFileSync(call.journal, `${JSON.stringify({ key: call.key, provider: call.provider, stage, ...line })}\n`);
    journal({});
    const submitted = await reply(await fetch(`${base}/v1/${stage}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': call.key }, body: JSON.stringify(bodyOf(kind, params, inputs, key)),
    }), `POST /v1/${stage}`);
    if (typeof submitted.task !== 'string' || !submitted.task) throw new Stopped({ failed: `the provider answered POST /v1/${stage} with no task` });
    journal({ task: submitted.task });
    const done = await finished(base, submitted.task, plant);
    const signed = done.result?.files ?? {};
    const files = {};
    for (const [name, url] of Object.entries(signed)) files[name] = await download(base, submitted.task, name, url, plant);
    if (kind !== 'drawing' && !files.glb) throw new Stopped({ failed: `the provider's task ${submitted.task} delivered no glb` });
    const outputs = outputsOf(kind, params, inputs, files, plant);
    const snap = kind === 'drawing' && params.pixel && plant !== 'drawing_unsnapped' ? onGrid(params, outputs, plant, palettesOf(inputs)) : undefined;
    const tasks = [{ stage, task: submitted.task }];
    answer({ outputs: encoded({ ...outputs, record: text({ made_by: madeBy(kind, params, tasks, Object.values(signed)[0], plant, key, snap) }) }) });
  } catch (e) {
    if (e instanceof Stopped) return answer(e.reply);
    return answer({ failed: e instanceof Error ? e.message : String(e) });
  }
}
