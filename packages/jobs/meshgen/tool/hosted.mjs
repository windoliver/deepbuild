import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { baseColourImage, imageOf, readGlb, turnedToFaceZ, verticesTurned, withImage } from './glb.mjs';
import { decodePng, encodeRgba } from './png.mjs';
import { composite, regionMask, regionTriangles } from './edit.mjs';
import { offGrid, paletteOf, reducer, snapper } from './pixel.mjs';
import { holdOf } from './hold.mjs';
import { keyFor } from './key.mjs';
import { editOf, requestOf } from './sprite-edit.mjs';
import { besideOf, besideRequestOf } from './sprite-beside.mjs';
import { CANVAS, keyed, placed, placementOf, readerOf, readings, registered, videoOnly } from './flipbook.mjs';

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

function bodyOf(kind, params, inputs, key, request, staged) {
  const own = { model: descriptor.model, params: params.params ?? {} };
  if (kind === 'mesh') return { ...own, prompt: params.prompt, images: inputs.image ?? [], targets: params.targets ?? null };
  if (kind === 'texture') return { ...own, prompt: params.prompt, mesh: inputs.mesh, ...(params.edit && { edit: { region: params.edit.region, padding: params.edit.padding ?? 4 } }) };
  if (kind === 'rig') return { ...own, mesh: inputs.mesh, height: params.height ?? null };
  if (kind === 'animate') return { ...own, mesh: inputs.mesh, ...motionOf(params) };
  if (staged) return { ...own, prompt: params.prompt, size: [CANVAS, CANVAS], alpha: params.alpha, key: key.color, motion: shotOf(params), image: staged.request.toString('base64') };
  if (request) return { ...own, prompt: params.prompt, frames: params.frames, size: params.size, alpha: params.alpha, key: key.color, ...(params.edit ? { edit: { change: params.edit.change, image: request.bytes.toString('base64') } } : { beside: { image: request.bytes.toString('base64') } }) };
  return { ...own, prompt: params.prompt, frames: params.frames, ...(params.pixel?.from !== 'flat' && { size: params.size }), alpha: params.alpha, key: key.color, ...(inputs.reference?.[0] && { reference: inputs.reference[0] }) };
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

const shotOf = ({ motion }) => ({ action: motion.action, loop: motion.loop ?? false, duration: motion.duration ?? 6 });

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

function requested(params, inputs, plant) {
  const { edit, pixel } = params;
  if (params.frames !== 1) throw new Stopped({ refused: `a drawing edit makes one frame, and frames is ${params.frames}` });
  const source = [inputs.reference ?? []].flat().map((b64) => Buffer.from(String(b64), 'base64')).find((b) => sha256(b) === edit.of);
  if (!source) throw new Stopped({ refused: `edit.of names ${edit.of}, and no reference input has that hash` });
  const room = edit.room ?? [0, 0, 0, 0];
  let request;
  try { request = requestOf(source, { frame: edit.frame ?? 0, room, plant }); } catch (e) { throw new Stopped({ refused: `the source ${edit.of} can't be edited: ${e.message}` }); }
  const size = [Math.ceil(request.cols / pixel.cell) * pixel.cell, Math.ceil(request.rows / pixel.cell) * pixel.cell];
  if (params.size[0] !== size[0] || params.size[1] !== size[1]) {
    throw new Stopped({ refused: `a drawing edit stores its source with room [${room.join(', ')}], ${request.cols} × ${request.rows} cells grown to whole ${pixel.cell} px cells, so its size is [${size.join(', ')}], not [${params.size.join(', ')}]` });
  }
  return { source, request };
}

function taken({ edit, pixel }, inputs, { source, request }, result, plant) {
  const palette = paletteOf(pixel.palette, palettesOf(inputs));
  if (!result) throw new Stopped({ failed: 'the provider delivered no frame_0 for the drawing edit' });
  let made;
  try { made = editOf(source, result, { frame: edit.frame ?? 0, room: edit.room ?? [0, 0, 0, 0], region: edit.region, palette, cell: pixel.cell, plant }); } catch (e) { throw new Stopped({ failed: `the provider's frame_0 doesn't read as a PNG to edit on: ${e.message}` }); }
  if (made.refused) throw new Stopped({ refused: made.refused });
  return {
    outputs: { 'frame.0': made.bytes, request: request.bytes, region: made.picture },
    record: { edit: { of: edit.of, request: sha256(request.bytes), found: made.found, kept: made.kept, region: made.region } },
  };
}

function ruled(params, inputs) {
  if (params.frames !== 1) throw new Stopped({ refused: `a drawing beside its reference makes one frame, and frames is ${params.frames}` });
  const reference = [inputs.reference ?? []].flat().map((b64) => Buffer.from(String(b64), 'base64')).find((b) => sha256(b) === params.beside);
  if (!reference) throw new Stopped({ refused: `beside names ${params.beside}, and no reference input has that hash` });
  try { return { source: reference, request: besideRequestOf(reference, params.size) }; } catch (e) { throw new Stopped({ refused: `the reference ${params.beside} can't be drawn beside: ${e.message}` }); }
}

function drawnBeside({ beside, pixel, size }, inputs, { source, request }, result, plant) {
  if (!result) throw new Stopped({ failed: 'the provider delivered no frame_0 for the drawing beside its reference' });
  let made;
  try { made = besideOf(source, result, { size, palette: paletteOf(pixel.palette, palettesOf(inputs)), plant }); } catch (e) { throw new Stopped({ failed: `the provider's frame_0 doesn't read as a PNG to read beside its reference: ${e.message}` }); }
  if (made.refused) throw new Stopped({ refused: made.refused });
  return {
    outputs: { 'frame.0': made.bytes, request: request.bytes },
    record: { beside: { of: beside, request: sha256(request.bytes), found: made.found, block: made.block, offset: made.offset, specks: made.specks } },
  };
}

function staging(params, inputs, key) {
  const stills = [inputs.reference ?? []].flat();
  if (params.edit) throw new Stopped({ refused: 'a drawing with motion moves its one approved still, so it takes no edit' });
  if (stills.length !== 1) throw new Stopped({ refused: `a drawing with motion moves one approved still, and it was given ${stills.length}` });
  let still;
  try { still = decodePng(Buffer.from(String(stills[0]), 'base64')); } catch (e) { throw new Stopped({ refused: `the still can't be read as a PNG: ${e.message}` }); }
  if (params.size[0] !== still.width || params.size[1] !== still.height) throw new Stopped({ refused: `a flipbook's frames are its still's size, [${still.width}, ${still.height}], not [${params.size.join(', ')}]` });
  const placement = placementOf([still.width, still.height], params.pixel);
  if (placement.refused) throw new Stopped({ refused: placement.refused });
  const { request, mask } = placed(still, placement, key.color, !!params.pixel);
  return { placement, mask, request: encodeRgba(CANVAS, CANVAS, request) };
}

async function decoded(decode, out, clip) {
  writeFileSync(join(out, 'clip'), clip);
  let response;
  try { response = await fetch(`http://${decode}/decode/clip`, { method: 'POST' }); } catch (e) { throw new Stopped({ blocked: { code: 'clip.decode', reason: `the decode worker can't be reached: ${e.message}` } }); }
  const reply = await response.json().catch(() => undefined);
  if (!response.ok) throw new Stopped({ blocked: { code: 'clip.decode', reason: `the decode worker can't run: ${reply?.error ?? response.status}` } });
  if (reply?.error || reply?.refused) throw new Stopped({ failed: `the provider's clip doesn't decode: ${reply.error ?? JSON.stringify(reply.refused)}` });
  const video = reply?.decoded?.streams?.find((s) => s.type === 'video');
  if (!video?.frames?.length) throw new Stopped({ failed: "the provider's clip holds no video frames" });
  if (video.size[0] !== CANVAS || video.size[1] !== CANVAS) throw new Stopped({ failed: `the provider's clip is ${video.size.join(' × ')}, and it was asked on the ${CANVAS} × ${CANVAS} canvas` });
  return video;
}

async function flipbookOf(params, inputs, staged, delivered, { decode, out }, key, plant) {
  if (!delivered) throw new Stopped({ failed: 'the provider delivered no clip for the drawing with motion' });
  let clip;
  try { clip = plant === 'clip-keeps-sound' ? delivered : videoOnly(delivered).bytes; } catch (e) { throw new Stopped({ failed: `the provider's clip can't be stored: ${e.message}` }); }
  const video = await decoded(decode, out, clip);
  const folder = join(out, 'clip.frames');
  const loop = params.motion.loop ?? false;
  const reader = params.pixel && plant !== 'clip-pixel-unread' ? readerOf(params.size, staged.placement, paletteOf(params.pixel.palette, palettesOf(inputs)), holdOf(params.pixel, plant), plant) : undefined;
  const warms = reader?.holds && loop && plant !== 'hold_starts_cold';
  const read = readings(staged.mask);
  const files = [];
  const write = (i, image) => {
    writeFileSync(join(out, `frame.${i}`), encodeRgba(image.width, image.height, image.data));
    files.push(`frame.${i}`);
  };
  for (const [i, frame] of video.frames.entries()) {
    const at = join(folder, frame.file);
    const bgra = readFileSync(at);
    rmSync(at);
    const canvas = keyed(bgra, CANVAS, CANVAS, key.color, plant);
    if (plant === 'clip-key-slow') await sleep(500);
    read.add(canvas);
    if (!reader) write(i, registered(canvas, params.size, staged.placement, plant));
    else if (!warms) write(i, reader.read(reader.crop(canvas)));
    else {
      const part = reader.crop(canvas);
      reader.warm(part);
      writeFileSync(join(folder, `held.${i}`), part);
    }
  }
  if (warms) video.frames.forEach((_, i) => write(i, reader.read(readFileSync(join(folder, `held.${i}`)))));
  rmSync(folder, { recursive: true, force: true });
  const verdict = read.verdict(params.motion.loop ?? false);
  if (verdict.refused && plant !== 'clip-readings-skipped') throw new Stopped({ refused: verdict.refused });
  return {
    files: [...files, 'clip'],
    clip: { asset: sha256(clip), transform: staged.placement, key: key.color, readings: verdict.readings },
    hold: reader && video.frames.length > 1 ? reader.flips(loop) : undefined,
  };
}

function onGrid(params, outputs, plant, palettes) {
  let flat = params.pixel.from === 'flat';
  const hold = holdOf(params.pixel, plant);
  const grid = flat ? undefined : snapper(params.size, params.pixel.palette, { plant, palettes, hold });
  let cells;
  const made = Object.entries(outputs).map(([name, bytes], i) => {
    const pixelled = () => (flat ? (cells ??= reducer(params.size, params.pixel, { plant, palettes, hold })).reduce(bytes, name) : grid.snap(bytes, name));
    let one;
    try {
      one = pixelled();
      if (plant === 'grid_refusal_kept_as_flat' && one.refused?.startsWith('pixel.no_grid')) { flat = true; one = pixelled(); }
    } catch (e) { throw new Stopped({ failed: `the provider's frame_${i} doesn't read as a PNG to ${flat ? 'reduce to its cells' : 'snap to the grid'}: ${e.message}` }); }
    if (one.refused) throw new Stopped({ refused: one.refused });
    outputs[name] = one.bytes;
    return one;
  });
  const pixels = made.reduce((n, s) => n + s.pixels, 0);
  const disagree = made.reduce((n, s) => n + (s.reduce ?? s.snap).disagree * s.pixels, 0) / pixels;
  const held = made.length > 1 && { hold: (cells ?? grid).flips };
  if (flat) return { reduce: { per_cell: made[0].reduce.per_cell, disagree, lone: [0, 1].map((p) => made.reduce((n, s) => n + s.reduce.lone[p], 0)) }, ...held };
  const least = made.reduce((low, s) => (s.snap.support < low.snap.support ? s : low));
  return { snap: { block: made[0].snap.block, support: least.snap.support, chance: least.snap.chance, disagree }, ...held };
}

function madeBy(kind, params, tasks, signed, plant, key, pixelled, drawn, clip, hold) {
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
    ...pixelled,
    ...drawn,
    ...(clip && { clip }),
    ...(hold && { hold }),
  };
}

export async function run(kind) {
  const { params, inputs, call, out, decode } = JSON.parse(readFileSync(0, 'utf8'));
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
    if (kind === 'drawing' && params.edit && !params.pixel) throw new Stopped({ refused: 'a drawing edit is read cell by cell on its source, so it needs pixel' });
    if (kind === 'drawing' && params.pixel?.from === 'flat' && (params.edit || params.motion)) throw new Stopped({ refused: `a drawing ${params.edit ? 'edit' : 'with motion'} is read on its source's own cells, so its pixel.from is grid, not flat` });
    if (kind === 'drawing' && params.edit && (params.key ?? 'auto') !== 'auto') throw new Stopped({ refused: `a drawing edit asks on the first key its source holds no pixel of, so its key stays auto, not ${params.key}` });
    if (kind === 'drawing' && params.beside) {
      const apart = !params.pixel ? 'it needs pixel' : params.edit ? 'it takes no edit' : params.motion ? 'it takes no motion' : params.pixel.from === 'flat' ? 'its pixel.from is grid, not flat' : (params.key ?? 'auto') !== 'auto' ? `its key stays auto, not ${params.key}` : undefined;
      if (apart) throw new Stopped({ refused: `a drawing beside its reference is read on the reference's own cells, so ${apart}` });
    }
    const editing = kind === 'drawing' && params.edit ? requested(params, inputs, plant) : kind === 'drawing' && params.beside ? ruled(params, inputs) : undefined;
    const key = editing ? { ...keyFor('auto', editing.source, plant), color: editing.request.key, chosen: 'auto' } : kind === 'drawing' ? keyFor(params.key, inputs.reference?.[0] && Buffer.from(inputs.reference[0], 'base64'), plant) : undefined;
    if (key && !key.color) throw new Stopped({ blocked: { code: 'drawing.key', lean: key.lean, reason: 'every key clashes with the approved reference, so no ground is safe to ask on' } });
    if (plant === 'key-read-slow' && inputs.reference?.length) await sleep(60);
    const staged = kind === 'drawing' && params.motion ? staging(params, inputs, key) : undefined;
    if (plant === 'drawing-still-slow' && kind === 'drawing' && !staged) await sleep(200);
    const base = `http://${call.via ?? call.provider}`;
    const stage = STAGE[kind];
    const journal = (line) => appendFileSync(call.journal, `${JSON.stringify({ key: call.key, provider: call.provider, stage, ...line })}\n`);
    journal({});
    const submitted = await reply(await fetch(`${base}/v1/${stage}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': call.key }, body: JSON.stringify(bodyOf(kind, params, inputs, key, editing?.request, staged)),
    }), `POST /v1/${stage}`);
    if (typeof submitted.task !== 'string' || !submitted.task) throw new Stopped({ failed: `the provider answered POST /v1/${stage} with no task` });
    journal({ task: submitted.task });
    const done = await finished(base, submitted.task, plant);
    const signed = done.result?.files ?? {};
    const files = {};
    for (const [name, url] of Object.entries(signed)) files[name] = await download(base, submitted.task, name, url, plant);
    if (kind !== 'drawing' && !files.glb) throw new Stopped({ failed: `the provider's task ${submitted.task} delivered no glb` });
    const tasks = [{ stage, task: submitted.task }];
    if (staged) {
      const flipbook = await flipbookOf(params, inputs, staged, files.clip, { decode, out }, key, plant);
      const record = text({ made_by: madeBy(kind, params, tasks, Object.values(signed)[0], plant, key, undefined, undefined, flipbook.clip, flipbook.hold) });
      return answer({ outputs: encoded({ request: staged.request, record }), files: flipbook.files });
    }
    const edited = !editing ? undefined : params.edit ? taken(params, inputs, editing, files.frame_0, plant) : drawnBeside(params, inputs, editing, files.frame_0, plant);
    const outputs = edited?.outputs ?? outputsOf(kind, params, inputs, files, plant);
    const pixelled = kind === 'drawing' && params.pixel && !edited && plant !== 'drawing_unsnapped' ? onGrid(params, outputs, plant, palettesOf(inputs)) : undefined;
    answer({ outputs: encoded({ ...outputs, record: text({ made_by: madeBy(kind, params, tasks, Object.values(signed)[0], plant, key, pixelled, edited?.record) }) }) });
  } catch (e) {
    if (e instanceof Stopped) return answer(e.reply);
    return answer({ failed: e instanceof Error ? e.message : String(e) });
  }
}
