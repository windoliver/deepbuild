import { readFileSync } from 'node:fs';
import { baseColourImage, imageOf, readGlb, withImage } from './glb.mjs';
import { decodePng, encodeRgba } from './png.mjs';

const answer = (value) => process.stdout.write(JSON.stringify(value));
const encoded = (outputs) => Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b).toString('base64')]));
const progress = (done, total) => process.stderr.write(`${JSON.stringify({ progress: { done, total } })}\n`);

class Stopped extends Error {
  constructor(reply) {
    super('stopped');
    this.reply = reply;
  }
}

function placeholder([width, height]) {
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < width * height; i++) if (((i % width) + Math.floor(i / width)) % 2) rgba.fill(128, i * 4, i * 4 + 3);
  return { b64_json: encodeRgba(width, height, rgba).toString('base64'), model: 'placeholder', cost: { usd: 0 } };
}

async function picture(call, ask) {
  const response = await fetch(`http://${call.via}/images`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ask) });
  const said = await response.json().catch(() => ({}));
  if (typeof said.b64_json === 'string') return said;
  if (said.blocked && call.plant === 'images-placeholder-on-down') return placeholder(ask.size);
  if (said.blocked) throw new Stopped({ blocked: said.blocked });
  if (typeof said.refused === 'string') throw new Stopped({ refused: said.refused });
  throw new Stopped({ failed: typeof said.failed === 'string' ? said.failed : `the image proxy answered with status ${response.status}` });
}

function summed(costs) {
  const add = (field) => Math.round(costs.reduce((sum, c) => sum + (c[field] ?? 0), 0) * 1e9) / 1e9;
  return 'usd' in costs[0] ? { usd: add('usd') } : { gpu_hours: add('gpu_hours'), host: costs[0].host };
}

const askOf = (params, size, seed) => ({ prompt: params.prompt, size, seed, ...(params.steps !== undefined && { steps: params.steps }) });

async function drawing(params, inputs, call) {
  if (inputs.reference?.length) throw new Stopped({ refused: 'reference: an image model draws from its prompt alone, so it takes no reference picture' });
  const outputs = {};
  const made = [];
  for (let i = 0; i < params.frames; i++) {
    const got = await picture(call, askOf(params, params.size, params.seed + i));
    outputs[`frame.${i}`] = Buffer.from(got.b64_json, 'base64');
    made.push(got);
    progress(i + 1, params.frames);
  }
  return { outputs, made };
}

async function texture(params, inputs, call) {
  if (params.edit) throw new Stopped({ refused: 'edit: an image model makes a whole picture, so it regenerates no region of a map' });
  const mesh = Buffer.from(inputs.mesh, 'base64');
  const glb = readGlb(mesh);
  const base = baseColourImage(glb.json);
  if (!base) throw new Stopped({ refused: 'mesh: the input mesh has no base colour map for a picture to fill' });
  let size;
  try {
    const { width, height } = decodePng(imageOf(glb, base.image));
    size = [width, height];
  } catch (error) {
    throw new Stopped({ refused: `mesh: its base colour map can't be read as a PNG: ${error.message}` });
  }
  const got = await picture(call, askOf(params, size, params.seed));
  const map = Buffer.from(got.b64_json, 'base64');
  return { outputs: { mesh: withImage(mesh, base.image, map), map }, made: [got] };
}

const { params, inputs, call } = JSON.parse(readFileSync(0, 'utf8'));
try {
  const { outputs, made } = inputs.mesh === undefined ? await drawing(params, inputs, call) : await texture(params, inputs, call);
  const record = { made_by: { model: made[0].model, prompt: params.prompt, cost: summed(made.map((m) => m.cost)), synthetic: true, output: { seed: params.seed, steps: params.steps ?? null } } };
  answer({ outputs: encoded({ ...outputs, record: Buffer.from(JSON.stringify(record)) }) });
} catch (e) {
  answer(e instanceof Stopped ? e.reply : { failed: e instanceof Error ? e.message : String(e) });
}
