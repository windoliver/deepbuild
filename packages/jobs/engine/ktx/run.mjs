import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PLANT = process.env.DEEP_1914_PLANT;
const MAPS = ['base_color', 'emission', 'normal', 'orm'];
const COLOR = new Set(['base_color', 'emission']);
const WASM = readFileSync(new URL('./ktx.wasm', import.meta.url));

class Refused extends Error {}

async function ktx(args, files) {
  const said = [];
  const m = await require('./ktx.cjs')({ wasmBinary: WASM, print: (t) => said.push(t), printErr: (t) => said.push(t) });
  for (const [name, bytes] of Object.entries(files)) m.FS.writeFile(name, bytes);
  let code;
  try { code = m.callMain(args); m._fflush(0); } catch (e) { code = typeof e?.status === 'number' ? e.status : 1; }
  return { code, said: said.join('\n'), read: (name) => Buffer.from(m.FS.readFile(name)) };
}

const pngSize = (b) => (b.length >= 24 && b.toString('ascii', 12, 16) === 'IHDR' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null);

function flags(map, mode, params) {
  const color = COLOR.has(map) || (PLANT === 'normal-srgb' && map === 'normal');
  const space = PLANT === 'tool-defaults' ? [] : color ? ['--assign-tf', 'srgb', '--assign-primaries', 'bt709'] : ['--assign-tf', 'linear', '--assign-primaries', 'none'];
  const encode = mode === 'uastc' ? ['--encode', 'uastc', ...(params.zstd > 0 ? ['--zstd', String(params.zstd)] : [])] : ['--encode', 'basis-lz'];
  return { color, args: ['--format', color ? 'R8G8B8A8_SRGB' : 'R8G8B8A8_UNORM', ...space, ...(PLANT === 'tool-defaults' ? [] : ['--fail-on-color-conversions']), ...encode] };
}

async function encode(params, inputs) {
  const outputs = {};
  const maps = {};
  for (const map of MAPS) {
    const files = [inputs[map] ?? []].flat().filter((b) => b.length);
    if (files.length > 1) throw new Refused(`texture.encode takes each map once, and ${map} came ${files.length} times`);
    const png = files[0];
    if (!png) { outputs[map] = Buffer.alloc(0); continue; }
    const size = pngSize(png);
    if (!size) throw new Refused(`${map} is no PNG`);
    const mode = params[map];
    if (mode === 'png') { outputs[map] = png; maps[map] = { mode, width: size[0], height: size[1], levels: 1 }; continue; }
    const scale = params.max_size && Math.max(...size) > params.max_size ? params.max_size / Math.max(...size) : 1;
    const [width, height] = size.map((s) => Math.max(1, Math.round(s * scale)));
    const { color, args } = flags(map, mode, params);
    const ran = await ktx(['create', ...args, ...(scale < 1 ? ['--width', String(width), '--height', String(height)] : []), ...(params.mips ? ['--generate-mipmap'] : []), '--compare-psnr', '/in.png', '/out.ktx2'], { '/in.png': png });
    if (ran.code !== 0) throw new Refused(`ktx create refused ${map}: ${ran.said.trim()}`);
    const file = ran.read('/out.ktx2');
    const level0 = /Level 0:\s*\n\s*PSNR:\s*([0-9.]+)/.exec(ran.said) ?? /PSNR Max:\s*([0-9.]+)/.exec(ran.said);
    if (!level0) throw new Refused(`ktx create reported no PSNR for ${map}: ${ran.said.trim()}`);
    outputs[map] = file;
    maps[map] = { mode, width, height, levels: file.readUInt32LE(40), transfer: color ? 'srgb' : 'linear', primaries: color ? 'bt709' : 'unspecified', psnr: Number(level0[1]) };
  }
  return { ...outputs, receipt: Buffer.from(`${JSON.stringify({ maps })}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const bytes = Object.fromEntries(Object.entries(inputs).map(([n, v]) => [n, [v].flat().map((x) => Buffer.from(String(x), 'base64'))]));
  const wrote = await encode(params, bytes);
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `texture.encode: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
