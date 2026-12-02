// #2033 hand e2e: the real deep-gpu draws AC3's and AC4's local-light scenes (tests/acceptance/2033) under a shadowed
// spot or point light. For the wall, the CPU rays pick the plane pixels whose ray to the light runs 0.25 m or more
// inside it, and a pixel the shadowed frame lights more than 4 codes above the light-off frame is a leak. For a sphere
// or the box, a pixel the rays call lit (AC3's reading) more than 4 codes off the `shadow: false` frame is a stripe.
// Either is painted magenta on the shadowed frame, written as <out>/<kind>-<d>-<subject>.rgb (640 × 480 RGB).
// Usage: DEEP_GPU_BIN=<deep-gpu> E2E_OUT=<dir> node --experimental-transform-types docs/evidence/2033/e2e.ts spot|point <d> wall|sphere4|box
//        node --experimental-transform-types docs/evidence/2033/e2e.ts grid <out.png> <base dir> <fix dir> <name.rgb>...
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { localFixture, fixtureDoc, view3dCall, runGpu, frame0, readFinal, classify, pixelsOf, LIT, type Subject } from '../../../tests/acceptance/2033/helpers.ts';

const [W, H] = [640, 480];
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer): number => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, body: Buffer): Buffer => {
  const t = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
  return Buffer.concat([len, t, c]);
};
/** An 8-bit RGB PNG of `rgb` (`w` × `h`). */
function png(rgb: Uint8Array, w: number, h: number): Buffer {
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

if (process.argv[2] === 'grid') {
  // Rows: the named frames; columns: base, fix, with a 4 px grey gutter.
  const [, , , outPng, baseDir, fixDir, ...names] = process.argv as string[];
  const gw = 2 * W + 4; const gh = names.length * (H + 4) - 4;
  const grid = new Uint8Array(gw * gh * 3).fill(128);
  names.forEach((name, r) => [baseDir!, fixDir!].forEach((dir, c) => {
    const img = readFileSync(join(dir, name));
    for (let y = 0; y < H; y++) grid.set(img.subarray(y * W * 3, (y + 1) * W * 3), ((r * (H + 4) + y) * gw + c * (W + 4)) * 3);
  }));
  writeFileSync(outPng!, png(grid, gw, gh));
} else {
  const out = process.env.E2E_OUT!;
  const bin = process.env.DEEP_GPU_BIN!;
  const kind = process.argv[2] as 'spot' | 'point';
  const d = Number(process.argv[3]);
  const subject = process.argv[4] as Subject;
  mkdirSync(out, { recursive: true });
  const f = localFixture(kind, d, subject);
  const ref = subject === 'wall' ? 'off' : 'noshadow';
  const calls = (['shadow', ref] as const).map((v) => { const doc = fixtureDoc(out, `${kind}-${d}-${subject}-${v}`, f.parts, f.cam, f.light, v); return view3dCall(doc.doc, doc.assets); });
  const replies = runGpu(bin, out, calls);
  const a = readFinal(out, frame0(replies[0]!, 's'), 's');
  const b = readFinal(out, frame0(replies[1]!, 'r'), 'r');
  const k = classify(f.parts, f.cam, f.light);
  const judged = subject === 'wall' ? pixelsOf(k.behind, 1) : pixelsOf(k.cls, LIT);
  const rgb = new Uint8Array(W * H * 3);
  for (let j = 0; j < W * H; j++) for (let c = 0; c < 3; c++) rgb[3 * j + c] = a[4 * j + c]!;
  let marked = 0;
  for (const j of judged) {
    let dmax = 0; for (let c = 0; c < 3; c++) dmax = Math.max(dmax, Math.abs(a[4 * j + c]! - b[4 * j + c]!));
    if (dmax > 4) { marked++; rgb[3 * j] = 255; rgb[3 * j + 1] = 0; rgb[3 * j + 2] = 255; }
  }
  console.log('judged', judged.length, subject === 'wall' ? 'leaks' : 'stripes', marked);
  writeFileSync(join(out, `${kind}-${d}-${subject}.rgb`), rgb);
}
