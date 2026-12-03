import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { REPO, baseCheckout, deepGpu, inconclusive, mergeBase, readTarget, view3d } from './drive.mjs';
import { nonFinitePixels, pictureProblems, plantedPlainPowerPicture } from './judges.mjs';

const AC5 = 'AC5 #1997.0b9a1ccc';
const AC4 = 'AC4 #1997.027a3102';
const TIMEOUT = 150 * 60_000;
const CASTLE = 'packs/examples/castle.json';

function decodePng(file) {
  let at = 8, width = 0, height = 0, channels = 4;
  const data = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8), body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = body[9] === 6 ? 4 : 3; }
    if (type === 'IDAT') data.push(body);
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(data)), stride = width * channels, rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      line[i] = (line[i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 4; k++) rgba[(y * width + x) * 4 + k] = k < channels ? line[x * channels + k] : 255;
    prev = line;
  }
  return { width, height, rgba };
}

const castleCall = (checkout) => {
  const doc = JSON.parse(readFileSync(join(checkout, CASTLE), 'utf8'));
  return {
    call: 'view3d', doc: join(checkout, CASTLE), look: JSON.parse(readFileSync(join(checkout, 'packs/examples/castle.look.json'), 'utf8')),
    size: doc.size, frames: 1, fps: 30, capture: [0], targets: ['final', 'linear'], packs: [join(checkout, 'packs/composites-1.0.0')],
  };
};

async function castleAt(checkout, targetDir) {
  if (process.platform !== 'darwin') inconclusive(`the picture runs on one Mac; this is ${process.platform}`);
  const bin = await deepGpu(checkout, targetDir);
  const { out, frames } = await view3d(bin, castleCall(checkout), checkout);
  const f = frames.find((x) => x.frame === 0);
  assert.ok(f?.final && f?.linear, `deep-gpu wrote the castle's final and linear targets at frame 0: ${JSON.stringify(frames).slice(0, 600)}`);
  const lin = readTarget(out, f.linear, 'f32');
  return { picture: decodePng(readTarget(out, f.final, 'png')), linear: new Float32Array(lin.buffer, lin.byteOffset, lin.length / 4) };
}

let change, base;
const changeCastle = () => (change ??= castleAt(REPO, join(REPO, 'target')));
const baseCastle = () => (base ??= (() => {
  const { base: commit, head } = mergeBase();
  if (commit === head) return changeCastle();
  const dir = baseCheckout(commit);
  return castleAt(dir, join(REPO, 'target/acceptance-1997/base-target'));
})());

test(`${AC5} the castle fixture differs from the merge base by at most 1 code value at any pixel`, { timeout: TIMEOUT }, async () => {
  const [now, then] = await Promise.all([changeCastle(), baseCastle()]);
  const problems = pictureProblems(now.picture, then.picture, `${CASTLE} at frame 0`);
  assert.equal(problems.length, 0, problems.join('\n'));
});

test(`${AC5} a planted decode by a plain 2.2 power moves dark pixels by more than 1 code value and fails, naming the first pixel`, { timeout: TIMEOUT }, async () => {
  const then = await baseCastle();
  const problems = pictureProblems(plantedPlainPowerPicture(then.picture), then.picture, 'planted_decode_by_plain_2_2_power castle');
  assert.ok(problems.some((p) => /planted_decode_by_plain_2_2_power castle: pixel \(\d+, \d+\) differs/.test(p)), `the judge must fail the planted castle naming a pixel: ${problems.join(' | ')}`);
});

test(`${AC4} no frame of the castle fixture holds a non-finite pixel in its linear target`, { timeout: TIMEOUT }, async () => {
  const now = await changeCastle();
  const problems = nonFinitePixels(now.linear, now.picture.width, `${CASTLE} at frame 0`);
  assert.equal(problems.length, 0, problems.join('\n'));
});
