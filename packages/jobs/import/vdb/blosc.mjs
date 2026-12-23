const HEADER = 16;
const SHUFFLED = 0x01;
const STORED = 0x02;
const BITS_SHUFFLED = 0x04;
const WHOLE_BLOCKS = 0x10;
const CODECS = ['blosclz', 'lz4', 'snappy', 'zlib', 'zstd'];
const MOST_STREAMS = 16;
const LEAST_STREAM = 128;

function lz4(from, to) {
  let at = 0;
  let put = 0;
  const byte = () => {
    if (at >= from.length) throw Error('an LZ4 stream ends early');
    return from[at++];
  };
  const longer = (n) => {
    if (n !== 15) return n;
    let more;
    do { more = byte(); n += more; } while (more === 255);
    return n;
  };
  while (at < from.length) {
    const token = byte();
    const literals = longer(token >> 4);
    if (at + literals > from.length || put + literals > to.length) throw Error('an LZ4 literal runs past its stream');
    to.set(from.subarray(at, at + literals), put);
    at += literals;
    put += literals;
    if (at === from.length) break;
    const back = byte() | (byte() << 8);
    const length = longer(token & 15) + 4;
    if (back === 0 || back > put || put + length > to.length) throw Error('an LZ4 match points outside its stream');
    for (let i = 0; i < length; i++, put++) to[put] = to[put - back];
  }
  if (put !== to.length) throw Error(`an LZ4 stream holds ${put} bytes where ${to.length} were due`);
}

function unshuffled(bytes, width) {
  const out = new Uint8Array(bytes.length);
  const count = Math.floor(bytes.length / width);
  for (let k = 0; k < width; k++) for (let i = 0; i < count; i++) out[i * width + k] = bytes[k * count + i];
  out.set(bytes.subarray(count * width), count * width);
  return out;
}

export function unblosc(bytes, due) {
  if (bytes.length < HEADER) throw Error(`a chunk of ${bytes.length} bytes is short of its header`);
  const flags = bytes[2];
  const width = bytes[3];
  const [total, blockSize, stated] = [4, 8, 12].map((at) => bytes.readUInt32LE(at));
  if (total !== due) throw Error(`a chunk states ${total} bytes of values where ${due} were due`);
  if (stated !== bytes.length) throw Error(`a chunk states ${stated} bytes and holds ${bytes.length}`);
  if (flags & STORED) return bytes.subarray(HEADER);
  const codec = CODECS[flags >> 5] ?? `codec ${flags >> 5}`;
  if (codec !== 'lz4' || flags & BITS_SHUFFLED) throw Error(`a chunk is ${flags & BITS_SHUFFLED ? 'bit-shuffled ' : ''}${codec}, and OpenVDB writes byte-shuffled lz4`);
  if (width === 0 || blockSize === 0) throw Error('a chunk states no block');
  const out = Buffer.alloc(total);
  for (let block = 0, start = 0; start < total; block++, start += blockSize) {
    const size = Math.min(blockSize, total - start);
    const streams = !(flags & WHOLE_BLOCKS) && size === blockSize && width <= MOST_STREAMS && blockSize / width >= LEAST_STREAM ? width : 1;
    const held = new Uint8Array(size);
    let at = bytes.readUInt32LE(HEADER + 4 * block);
    for (let k = 0; k < streams; k++) {
      const part = held.subarray((k * size) / streams, ((k + 1) * size) / streams);
      const length = bytes.readUInt32LE(at);
      const packed = bytes.subarray(at + 4, at + 4 + length);
      if (packed.length !== length) throw Error('a stream runs past its chunk');
      if (length === part.length) part.set(packed);
      else lz4(packed, part);
      at += 4 + length;
    }
    out.set(flags & SHUFFLED && width > 1 ? unshuffled(held, width) : held, start);
  }
  return out;
}
