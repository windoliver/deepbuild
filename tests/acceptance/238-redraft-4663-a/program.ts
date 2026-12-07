const OUT_AT = 4096;
const TEMPLATE_AT = 1024;
const STORES_AT = 8192;

function unsignedLeb(value: number): number[] {
  const bytes: number[] = [];
  let rest = value >>> 0;
  do {
    const low = rest & 0x7f;
    rest >>>= 7;
    bytes.push(rest === 0 ? low : low | 0x80);
  } while (rest !== 0);
  return bytes;
}

function signedLeb(value: number): number[] {
  const bytes: number[] = [];
  let rest = value | 0;
  for (;;) {
    const low = rest & 0x7f;
    rest >>= 7;
    const done = (rest === 0 && (low & 0x40) === 0) || (rest === -1 && (low & 0x40) !== 0);
    bytes.push(done ? low : low | 0x80);
    if (done) return bytes;
  }
}

const sized = (bytes: number[]): number[] => [...unsignedLeb(bytes.length), ...bytes];
const vector = (items: number[][]): number[] => [...unsignedLeb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...sized(body)];
const name = (text: string): number[] => sized([...Buffer.from(text, 'utf8')]);
const i32Const = (value: number): number[] => [0x41, ...signedLeb(value)];
const f32Const = (value: number): number[] => { const b = Buffer.alloc(4); b.writeFloatLE(value); return [0x43, ...b]; };
const localGet = (index: number): number[] => [0x20, index];
const localSet = (index: number): number[] => [0x21, index];

const f32Bytes = (values: number[]): number[] => values.flatMap((v) => { const b = Buffer.alloc(4); b.writeFloatLE(v); return [...b]; });
const u32Bytes = (values: number[]): number[] => values.flatMap((v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return [...b]; });

export const QUAD_MESH = {
  positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
  normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]],
  uv0: [[0, 0], [1, 0], [1, 1], [0, 1]],
  indices: [0, 1, 2, 0, 2, 3],
};

function quadTemplate(): number[] {
  return [
    ...u32Bytes([QUAD_MESH.positions.length, QUAD_MESH.indices.length]),
    ...f32Bytes(QUAD_MESH.positions.flat()),
    ...f32Bytes(QUAD_MESH.normals.flat()),
    ...f32Bytes(QUAD_MESH.uv0.flat()),
    ...u32Bytes(QUAD_MESH.indices),
  ];
}

function genBody(templateBytes: number): number[] {
  return sized([
    0x00,
    ...i32Const(7), ...f32Const(1.5), 0x10, ...unsignedLeb(1), 0x1a,
    ...i32Const(OUT_AT), ...i32Const(TEMPLATE_AT), ...i32Const(templateBytes), 0xfc, 0x0a, 0x00, 0x00,
    ...i32Const(0),
    0x0b,
  ]);
}

function arithmeticUnit(fn: number, unit: number): number[] {
  return [
    ...localGet(3), ...localGet(1), ...localGet(2), ...i32Const(unit % 5), 0x6b, 0xb2, 0x95, 0xbb, 0xa0, ...localSet(3),
    ...localGet(2), ...i32Const(4), 0x6c, ...i32Const(60), 0x71, ...localGet(0), ...localGet(2), 0x6a, 0x36, 0x02, ...unsignedLeb(STORES_AT),
    ...localGet(2), ...i32Const(3), 0x70, 0x45,
    0x04, 0x40, ...localGet(0), ...i32Const((fn * 31 + unit) & 0xffff), 0x73, ...localSet(0),
    0x05, ...localGet(0), ...i32Const(1 + (unit % 7)), 0x77, ...localSet(0),
    0x0b,
  ];
}

function fillerBody(fn: number, units: number): number[] {
  const loop: number[] = [0x03, 0x40];
  for (let unit = 0; unit < units; unit++) loop.push(...arithmeticUnit(fn, unit));
  loop.push(...localGet(2), ...i32Const(1), 0x6a, ...localSet(2), ...localGet(2), ...i32Const(4), 0x49, 0x0d, 0x00, 0x0b);
  return sized([
    0x02, 0x01, 0x7f, 0x01, 0x7c,
    ...loop,
    ...localGet(0), ...localGet(3), 0xfc, 0x02, 0x6a,
    0x0b,
  ]);
}

export function quadProviderOfAtLeast(minimumBytes: number): Buffer {
  const units = 16;
  const template = quadTemplate();
  const head = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const types = section(1, vector([
    [0x60, ...vector([[0x7e]]), ...vector([[0x7f]])],
    [0x60, ...vector([[0x7f], [0x7d]]), ...vector([[0x7f]])],
  ]));
  const memory = section(5, vector([[0x01, 0x01, 0x01]]));
  const globals = section(6, vector([61440, 62464, OUT_AT].map((at) => [0x7f, 0x00, ...i32Const(at), 0x0b])));
  const exports = section(7, vector([
    [...name('memory'), 0x02, 0x00],
    [...name('gen'), 0x00, 0x00],
    [...name('params_at'), 0x03, 0x00],
    [...name('assets_at'), 0x03, 0x01],
    [...name('out_at'), 0x03, 0x02],
  ]));
  const data = section(11, vector([[0x00, ...i32Const(TEMPLATE_AT), 0x0b, ...sized(template)]]));
  const bodies: number[][] = [genBody(template.length)];
  const assemble = (): Buffer => {
    const functions = section(3, vector(bodies.map((_, i) => unsignedLeb(i === 0 ? 0 : 1))));
    const code = section(10, vector(bodies));
    return Buffer.from([...head, ...types, ...functions, ...memory, ...globals, ...exports, ...code, ...data]);
  };
  for (let program = assemble(); ; program = assemble()) {
    if (program.length >= minimumBytes) return program;
    const missing = minimumBytes - program.length;
    const body = fillerBody(bodies.length, units);
    for (let added = 0; added < missing; added += body.length + 1) bodies.push(fillerBody(bodies.length, units));
  }
}
