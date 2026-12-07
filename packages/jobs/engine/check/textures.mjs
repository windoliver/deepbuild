import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { readPng } from './png.mjs';

const require = createRequire(import.meta.url);
const WASM = readFileSync(new URL('./ktx.wasm', import.meta.url));
const MAPS = ['base_color', 'emission', 'normal', 'orm'];
const COLOR = new Set(['base_color', 'emission']);
const TRANSFER = { 1: 'linear', 2: 'sRGB' };
const PRIMARIES = { 0: 'unspecified', 1: 'BT.709' };
const PSNR_SLACK = 0.01;

const given = (list) => [list ?? []].flat().map((b) => Buffer.from(b)).filter((b) => b.length);

export function checkPacked(params, inputs, outputs) {
  const found = [];
  const maps = Object.fromEntries(Object.entries(inputs).flatMap(([n, l]) => given(l).slice(0, 1).map((b) => [n, readPng(b, n)])));
  for (const [name, channels] of [['orm', ['r', 'g', 'b']], ['mask_map', ['r', 'g', 'b', 'a']]]) {
    const spec = params[name];
    const bytes = Buffer.from(outputs[name] ?? []);
    if (spec === null) { if (bytes.length) found.push(`${name} wasn't asked for, and the job wrote ${bytes.length} bytes of it`); continue; }
    const out = readPng(bytes, name);
    channels.forEach((ch, c) => {
      const from = spec[ch];
      const map = typeof from === 'string' ? maps[from] : undefined;
      if (typeof from === 'string' && (!map || map.width !== out.width || map.height !== out.height)) { found.push(`${name}'s ${ch} channel reads ${from}, which isn't given at ${out.width}×${out.height}`); return; }
      const want = (i) => (map ? map.pixels[i * 4] : Math.round(Math.min(1, Math.max(0, from)) * 255));
      for (let i = 0; i < out.width * out.height; i += 1) {
        if (out.pixels[i * 4 + c] === want(i)) continue;
        found.push(`${name}'s ${ch} channel at texel (${i % out.width}, ${Math.floor(i / out.width)}) is ${out.pixels[i * 4 + c]}, and its source ${typeof from === 'string' ? from : from} gives ${want(i)}`);
        return;
      }
    });
  }
  return found;
}

async function ktx(args, files) {
  const said = [];
  const m = await require('./ktx.cjs')({ wasmBinary: WASM, print: (t) => said.push(t), printErr: (t) => said.push(t) });
  for (const [name, bytes] of Object.entries(files)) m.FS.writeFile(name, bytes);
  let code;
  try { code = m.callMain(args); m._fflush(0); } catch (e) { code = typeof e?.status === 'number' ? e.status : 1; }
  return { code, said: said.join('\n').trim(), read: (name) => Buffer.from(m.FS.readFile(name)) };
}

const encoded = (params, inputs, outputs) => MAPS.filter((m) => params[m] !== 'png' && given(inputs[m]).length).map((m) => ({ map: m, file: Buffer.from(outputs[m] ?? []), png: given(inputs[m])[0] }));

export function checkColor(params, inputs, outputs) {
  const found = [];
  for (const { map, file } of encoded(params, inputs, outputs)) {
    if (file.length < 80 || file.toString('latin1', 1, 7) !== 'KTX 20') { found.push(`${map} is no KTX2 file`); continue; }
    const block = file.readUInt32LE(48) + 4;
    const primaries = file[block + 9];
    const transfer = file[block + 10];
    const [wantTransfer, wantPrimaries] = COLOR.has(map) ? [2, 1] : [1, 0];
    if (transfer !== wantTransfer || primaries !== wantPrimaries) {
      found.push(`${map} declares the ${TRANSFER[transfer] ?? `transfer function ${transfer}`} transfer function with ${PRIMARIES[primaries] ?? `primaries ${primaries}`} primaries; ${COLOR.has(map) ? 'a color map is sRGB with BT.709 primaries' : 'a data map is linear with primaries unspecified'}`);
    }
  }
  return found;
}

export async function checkGltf(params, inputs, outputs) {
  const found = [];
  for (const { map, file } of encoded(params, inputs, outputs)) {
    const ran = await ktx(['validate', '--gltf-basisu', '/map.ktx2'], { '/map.ktx2': file });
    if (ran.code !== 0) found.push(`${map} fails ktx validate --gltf-basisu: ${ran.said}`);
  }
  return found;
}

const luma = (p, i) => (13938 * p[i] + 46869 * p[i + 1] + 4729 * p[i + 2] + 32768) >>> 16;

export function psnr(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum += (luma(a, i) - luma(b, i)) ** 2;
  const rms = Math.sqrt(sum / (a.length / 4));
  return rms ? Math.min(100, Math.max(0, 20 * Math.log10(255 / rms))) : 100;
}

export async function checkDecode(params, inputs, outputs) {
  const found = [];
  let receipt;
  try { receipt = JSON.parse(Buffer.from(outputs.receipt ?? []).toString('utf8')); } catch { return ['the receipt isn\'t JSON']; }
  for (const { map, file, png } of encoded(params, inputs, outputs)) {
    const source = readPng(png, map);
    const ran = await ktx(['extract', '--level', '0', '--transcode', 'rgba8', '--raw', '/map.ktx2', '/map.raw'], { '/map.ktx2': file });
    if (ran.code !== 0) { found.push(`${map} doesn't transcode: ${ran.said}`); continue; }
    const decoded = ran.read('/map.raw');
    if (decoded.length !== source.width * source.height * 4) continue;
    const measured = psnr(decoded, source.pixels);
    const claimed = receipt?.maps?.[map]?.psnr;
    if (typeof claimed !== 'number' || measured < claimed - PSNR_SLACK) found.push(`${map} decodes back at ${measured.toFixed(3)} dB PSNR from its PNG, under the encoder's own ${typeof claimed === 'number' ? `${claimed.toFixed(3)} dB` : 'error, which the receipt doesn\'t give'}`);
  }
  return found;
}
