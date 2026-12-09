import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pixels } from './images.ts';

const CWEBP = '/opt/homebrew/bin/cwebp';

export function losslessWebp(png: Buffer): Buffer {
  if (!existsSync(CWEBP)) throw Error(`BLOCKED: ${CWEBP} (libwebp) is not on this machine, so the lossless WebP fixture can't be made; this is not a pass`);
  const dir = mkdtempSync(join(tmpdir(), 'dh1986-webp-'));
  try {
    writeFileSync(join(dir, 'in.png'), png);
    const ran = spawnSync(CWEBP, ['-quiet', '-lossless', '-exact', '-z', '9', join(dir, 'in.png'), '-o', join(dir, 'out.webp')], { encoding: 'utf8' });
    if (ran.status !== 0) throw Error(`BLOCKED: cwebp -lossless failed: ${ran.stderr}; this is not a pass`);
    return readFileSync(join(dir, 'out.webp'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const AVIF_PACKAGE = { name: '@jsquash/avif', version: '2.1.1', integrity: 'sha512-LMRxd0fMgfCLtobDh0/sFYJMMiRJTNYSEEWvRDKXlAeZ08t3gI5V+1thIT0XjXJ+SVG7Zug9B0XPyx0Ti5VRNA==' };
const AVIF_DIR = join(homedir(), '.cache', 'deepbuild-acceptance', `jsquash-avif-${AVIF_PACKAGE.version}`);
const AVIF_URL = `https://registry.npmjs.org/${AVIF_PACKAGE.name}/-/avif-${AVIF_PACKAGE.version}.tgz`;
const integrity = (bytes: Uint8Array): string => `sha512-${createHash('sha512').update(bytes).digest('base64')}`;

async function pinnedAvifCodec(): Promise<string> {
  const tarball = join(AVIF_DIR, 'avif.tgz');
  const codec = join(AVIF_DIR, 'package', 'codec', 'enc');
  mkdirSync(AVIF_DIR, { recursive: true });
  if (!existsSync(tarball) || integrity(readFileSync(tarball)) !== AVIF_PACKAGE.integrity) {
    let bytes: Buffer;
    try { bytes = Buffer.from(await (await fetch(AVIF_URL)).arrayBuffer()); } catch (e) { throw Error(`BLOCKED: ${AVIF_PACKAGE.name} ${AVIF_PACKAGE.version} couldn't be fetched from ${AVIF_URL}: ${String(e)}; this is not a pass`); }
    if (integrity(bytes) !== AVIF_PACKAGE.integrity) throw Error(`BLOCKED: ${AVIF_URL} isn't the pinned ${AVIF_PACKAGE.name} ${AVIF_PACKAGE.version} (${integrity(bytes)}); this is not a pass`);
    const partial = `${tarball}.${process.pid}`;
    writeFileSync(partial, bytes);
    renameSync(partial, tarball);
    rmSync(join(AVIF_DIR, 'package'), { recursive: true, force: true });
  }
  if (!existsSync(join(codec, 'avif_enc.wasm'))) {
    const untar = spawnSync('tar', ['-xzf', tarball, '-C', AVIF_DIR], { encoding: 'utf8' });
    if (untar.status !== 0) throw Error(`BLOCKED: the pinned ${AVIF_PACKAGE.name} didn't unpack: ${untar.stderr}; this is not a pass`);
  }
  return codec;
}

export async function losslessAvif(p: Pixels): Promise<Buffer> {
  const codec = await pinnedAvifCodec();
  const factory = (await import(pathToFileURL(join(codec, 'avif_enc.js')).href)).default;
  const module = await factory({ wasmBinary: readFileSync(join(codec, 'avif_enc.wasm')) });
  const rgba8 = Uint8Array.from(p.rgba);
  const options = { quality: 100, qualityAlpha: -1, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, speed: 6, subsample: 3, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8, lossless: true };
  const out: Uint8Array | null = module.encode(rgba8, p.width, p.height, options);
  if (!out) throw Error(`BLOCKED: the pinned ${AVIF_PACKAGE.name} encoder wrote nothing; this is not a pass`);
  return Buffer.from(out);
}
