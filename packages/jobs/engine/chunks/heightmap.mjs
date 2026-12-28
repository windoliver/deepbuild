import { createReadStream } from 'node:fs';
import { Readable, pipeline } from 'node:stream';
import { createInflate } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const PIECE = 65536;

export class Refused extends Error {}

async function* packed(file, head) {
  const source = createReadStream(file)[Symbol.asyncIterator]();
  let held = Buffer.alloc(0);
  const take = async (bytes) => {
    while (held.length < bytes) {
      const next = await source.next();
      if (next.done) throw new Refused('the heightmap ends before its PNG does');
      held = Buffer.concat([held, next.value]);
    }
    const taken = held.subarray(0, bytes);
    held = held.subarray(bytes);
    return taken;
  };
  if (!(await take(8)).equals(SIGNATURE)) throw new Refused('the heightmap is no PNG');
  for (;;) {
    const lead = await take(8);
    const type = lead.toString('latin1', 4);
    if (type === 'IEND') return;
    for (let left = lead.readUInt32BE(0); left > 0;) {
      const piece = await take(Math.min(left, PIECE));
      left -= piece.length;
      if (type === 'IHDR') Object.assign(head, { width: piece.readUInt32BE(0), height: piece.readUInt32BE(4), grey16: piece[8] === 16 && piece[9] === 0 && piece[12] === 0 });
      if (type === 'IDAT') yield piece;
    }
    await take(4);
  }
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
const PREDICTED = [() => 0, (a) => a, (_a, b) => b, (a, b) => (a + b) >> 1, paeth];

function unfilter(line, above) {
  const predicted = PREDICTED[line[0]];
  if (!predicted) throw new Refused(`the heightmap's PNG names the row filter ${line[0]}`);
  for (let i = 1; i < line.length; i += 1) line[i] = (line[i] + predicted(i > 2 ? line[i - 2] : 0, above[i], i > 2 ? above[i - 2] : 0)) & 255;
}

export async function heights(file, begin) {
  const head = {};
  const inflated = pipeline(Readable.from(packed(file, head)), createInflate(), () => {});
  let line;
  let above;
  let samples;
  let each;
  let filled = 0;
  let row = 0;
  for await (const part of inflated) {
    if (!line) {
      if (!head.grey16) throw new Refused('a heightmap is a 16-bit greyscale PNG, not interlaced');
      [line, above, samples] = [new Uint8Array(1 + head.width * 2), new Uint8Array(1 + head.width * 2), new Uint16Array(head.width)];
      each = begin(head.width, head.height);
    }
    for (let from = 0; from < part.length && row < head.height;) {
      const bytes = Math.min(part.length - from, line.length - filled);
      line.set(part.subarray(from, from + bytes), filled);
      from += bytes;
      filled += bytes;
      if (filled < line.length) break;
      unfilter(line, above);
      for (let i = 0; i < samples.length; i += 1) samples[i] = (line[1 + i * 2] << 8) | line[2 + i * 2];
      each(samples, row);
      [line, above, filled, row] = [above, line, 0, row + 1];
    }
  }
  if (!line || row < head.height) throw new Refused(`the heightmap holds ${row} rows, fewer than its PNG declares`);
}
