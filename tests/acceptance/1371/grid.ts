const DTYPES = ['u8', 'u16', 'i16', 'u32', 'i32', 'f32', 'f64'] as const;
type Dtype = (typeof DTYPES)[number];
const WIDTH: Record<Dtype, number> = { u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4, f64: 8 };

interface GeoGrid {
  width: number; height: number; dtype: Dtype; origin: [number, number]; cell: [number, number]; crs: string; unit: string;
  values: number[]; masked: boolean[];
}

const aligned = (at: number): number => Math.ceil(at / 8) * 8;

export function decodeGrid(bytes: Buffer): GeoGrid {
  if (bytes.length < 64 || bytes.toString('latin1', 0, 8) !== 'GEOGRID1') throw Error(`not a geo.grid@1 file: it starts ${JSON.stringify(bytes.toString('latin1', 0, 8))}`);
  const version = bytes.readUInt32LE(8);
  if (version !== 1) throw Error(`geo.grid@1 version ${version}, want 1`);
  const width = bytes.readUInt32LE(12);
  const height = bytes.readUInt32LE(16);
  const dtype = DTYPES[bytes.readUInt32LE(20)];
  if (!dtype) throw Error(`geo.grid@1 dtype code ${bytes.readUInt32LE(20)} names no dtype`);
  const origin: [number, number] = [bytes.readDoubleLE(24), bytes.readDoubleLE(32)];
  const cell: [number, number] = [bytes.readDoubleLE(40), bytes.readDoubleLE(48)];
  const crsLength = bytes.readUInt32LE(56);
  const unitLength = bytes.readUInt32LE(60);
  const crs = bytes.toString('utf8', 64, 64 + crsLength);
  const unit = bytes.toString('utf8', 64 + crsLength, 64 + crsLength + unitLength);
  const cells = width * height;
  const valuesAt = aligned(64 + crsLength + unitLength);
  const maskAt = aligned(valuesAt + cells * WIDTH[dtype]);
  if (bytes.length < maskAt + Math.ceil(cells / 8)) throw Error(`geo.grid@1 of ${width} × ${height} ${dtype} is ${bytes.length} bytes, too short for its mask at ${maskAt}`);
  const read = (k: number): number => {
    const at = valuesAt + k * WIDTH[dtype];
    switch (dtype) {
      case 'u8': return bytes.readUInt8(at);
      case 'u16': return bytes.readUInt16LE(at);
      case 'i16': return bytes.readInt16LE(at);
      case 'u32': return bytes.readUInt32LE(at);
      case 'i32': return bytes.readInt32LE(at);
      case 'f32': return bytes.readFloatLE(at);
      case 'f64': return bytes.readDoubleLE(at);
    }
  };
  const values = Array.from({ length: cells }, (_, k) => read(k));
  const masked = Array.from({ length: cells }, (_, k) => ((bytes[maskAt + (k >> 3)]! >> (k & 7)) & 1) === 1);
  return { width, height, dtype, origin, cell, crs, unit, values, masked };
}
