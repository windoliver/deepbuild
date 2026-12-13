import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, askMeasured, DECODED_CAP, fixture, radiance, refusalOf, useTemp, Worker, writeFile, type JsonObject } from './helpers.ts';

const CASES = 10_000;
const COMMITTED = [
  'bands-none.exr', 'bands-rle.exr', 'bands-zips.exr', 'bands-zip.exr', 'bands-piz.exr', 'bands-b44.exr', 'bands-dwaa.exr',
  'bands-tiled.exr', 'bands-multipart.exr', 'gainmap.jpg', 'gainmap-stripped.jpg', 'sky.hdr', 'sky.exr', 'sky.jpg', 'sky.ktx2',
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mutated(bytes: Buffer, random: () => number): Buffer {
  if (random() < 0.5) return bytes.subarray(0, Math.floor(random() * bytes.length));
  const copy = Buffer.from(bytes);
  const flips = 1 + Math.floor(random() * 8);
  for (let i = 0; i < flips; i++) {
    const bit = Math.floor(random() * copy.length * 8);
    copy[bit >> 3]! ^= 1 << (bit & 7);
  }
  return copy;
}

const admittedOrNamed = (reply: JsonObject | null): boolean => {
  if (reply === null) return false;
  if (typeof reply['asset'] === 'object' && reply['asset'] !== null && !('refused' in reply)) return true;
  const refused = refusalOf(reply);
  return refused !== null && typeof refused['code'] === 'string' && refused['code'] !== '';
};

function fixtures(dir: string): [string, string][] {
  const bands = (x: number): number[] => { const v = [0.001, 0.18, 1, 1000][Math.floor(x / 16)]!; return [v, v, v]; };
  return [
    ...COMMITTED.map((n): [string, string] => [n, fixture(n)]),
    ['bands-rle.hdr', writeFile(dir, 'bands-rle.hdr', radiance(64, 32, bands))],
    ['bands-flat.hdr', writeFile(dir, 'bands-flat.hdr', radiance(64, 32, bands, { rle: false }))],
  ];
}

describe(`${AC[8]} fuzz: 10,000 seeded truncations and bit flips of each fixture end admitted or refused by name, the worker still running; a 65,536² header refused before any allocation`, () => {
  const temp = useTemp();

  it(`${AC[8]} every fixture is admitted unmutated, then each of 10,000 seeded truncations and bit flips ends as an admitted asset or a named refusal with the decode worker still running`, async () => {
    const dir = temp();
    const worker = new Worker();
    const failures: string[] = [];
    try {
      for (const [index, [name, path]] of fixtures(dir).entries()) {
        const original = readFileSync(path);
        const clean = await worker.ask({ op: 'probe', path });
        expect(refusalOf(clean), `${name} unmutated is admitted: ${JSON.stringify(clean).slice(0, 600)}`).toBeNull();
        const random = mulberry32(1635 * 1000 + index);
        const casePath = join(dir, `case-${name}`);
        for (let k = 0; k < CASES; k++) {
          writeFileSync(casePath, mutated(original, random));
          const reply = await worker.ask({ op: 'probe', path: casePath });
          if (worker.exited) expect.fail(`the decode worker exited (${worker.exited.code ?? worker.exited.signal}) on ${name} case ${k} (seed ${1635 * 1000 + index})`);
          if (!admittedOrNamed(reply)) failures.push(`${name} case ${k}: ${JSON.stringify(reply).slice(0, 300)}`);
        }
      }
      const last = await worker.ask({ op: 'probe', path: fixture('sky.hdr') });
      expect(refusalOf(last), 'the decode worker still answers after every case').toBeNull();
    } finally {
      const exit = await worker.close();
      expect(exit.code, 'the decode worker exits 0 when its input closes').toBe(0);
    }
    expect(failures.slice(0, 20), `${failures.length} cases ended neither admitted nor in a named refusal`).toEqual([]);
  }, 7_200_000);

  it(`${AC[8]} a Radiance header claiming 65,536 × 65,536 is refused against the decoded-image cap before any allocation`, () => {
    const dir = temp();
    const path = writeFile(dir, 'claims-65536.hdr', Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 65536 +X 65536\n', 'latin1'), Buffer.alloc(64, 7)]));
    const m = askMeasured({ op: 'probe', path });
    const refused = refusalOf(m.reply);
    expect(refused?.['code'], `claims-65536.hdr is refused at a cap: ${JSON.stringify(m.reply).slice(0, 600)}`).toBe('over_cap');
    expect(refused?.['cap'], 'claims-65536.hdr is refused against the decoded-image cap').toBe('max_decoded_bytes');
    expect(m.peakBytes, `claims-65536.hdr: the worker's peak memory ${m.peakBytes} B stays under the cap`).toBeLessThan(DECODED_CAP);
  });
});
