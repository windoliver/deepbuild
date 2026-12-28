import { createHash } from 'node:crypto';

function unsignedLeb(n) {
  const out = [];
  let v = BigInt(n);
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v !== 0n) b |= 0x80;
    out.push(b);
  } while (v !== 0n);
  return out;
}
function signedLeb(n) {
  const out = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
}
const nameBytes = (name) => {
  const bytes = [...Buffer.from(name, 'utf8')];
  return [...unsignedLeb(bytes.length), ...bytes];
};
const vector = (items) => [...unsignedLeb(items.length), ...items.flat()];
const section = (id, bytes) => [id, ...unsignedLeb(bytes.length), ...bytes];
const littleEndianF64 = (value) => {
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleLE(value);
  return [...bytes];
};

const I32 = 0x7f, I64 = 0x7e;
const END = 0x0b, NO_RESULT = 0x40;
const op = {
  if: [0x04, NO_RESULT], end: [END],
  localGet: (i) => [0x20, ...unsignedLeb(i)], globalGet: (i) => [0x23, ...unsignedLeb(i)], globalSet: (i) => [0x24, ...unsignedLeb(i)],
  f64Store: [0x39, 3, 0],
  i32: (n) => [0x41, ...signedLeb(n)], i64: (n) => [0x42, ...signedLeb(n)], f64: (value) => [0x44, ...littleEndianF64(value)],
  i64LtS: [0x53], i64GeS: [0x59], i32And: [0x71], i64Add: [0x7c], f64Mul: [0xa2], f64ConvertI64S: [0xb9],
};

const READS_AT = 0;
const WRITES_AT = 4096;
export const METERS_A_TICK = 0.25;
const ANCHOR_HEIGHT_M = 2;
const STEP_ARGUMENT = 0;
const X_TICKS = 2, Z_TICKS = 3;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function ticksAfterStep(path, step) {
  let [x, z] = path.start;
  for (const leg of path.legs) {
    const stepsOfLegDone = Math.max(0, Math.min(step + 1, leg.to) - leg.from);
    x += stepsOfLegDone * leg.dx;
    z += stepsOfLegDone * leg.dz;
  }
  return [x, z];
}
export function positionAfterStep(path, step) {
  const [x, z] = ticksAfterStep(path, step);
  return [x * METERS_A_TICK, ANCHOR_HEIGHT_M, z * METERS_A_TICK];
}

export function walkerProgram(path) {
  const global = (type, mutable, value) => [type, mutable, ...value, END];
  const exported = (name, kind, index) => [...nameBytes(name), kind, ...unsignedLeb(index)];
  const MEMORY = 2, GLOBAL = 3, FUNCTION = 0;
  const moveDuringLeg = ({ from, to, dx, dz }) => [
    ...op.localGet(STEP_ARGUMENT), ...op.i64(from), ...op.i64GeS,
    ...op.localGet(STEP_ARGUMENT), ...op.i64(to), ...op.i64LtS,
    ...op.i32And, ...op.if,
    ...op.globalGet(X_TICKS), ...op.i64(dx), ...op.i64Add, ...op.globalSet(X_TICKS),
    ...op.globalGet(Z_TICKS), ...op.i64(dz), ...op.i64Add, ...op.globalSet(Z_TICKS),
    ...op.end,
  ];
  const writeMeters = (offset, ticksGlobal) => [...op.i32(WRITES_AT + offset), ...op.globalGet(ticksGlobal), ...op.f64ConvertI64S, ...op.f64(METERS_A_TICK), ...op.f64Mul, ...op.f64Store];
  const functionBody = (code) => {
    const bytes = [...vector([]), ...code, END];
    return [...unsignedLeb(bytes.length), ...bytes];
  };
  const step = functionBody([
    ...path.legs.flatMap(moveDuringLeg),
    ...writeMeters(0, X_TICKS),
    ...op.i32(WRITES_AT + 8), ...op.f64(ANCHOR_HEIGHT_M), ...op.f64Store,
    ...writeMeters(16, Z_TICKS),
  ]);
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vector([[0x60, ...vector([[I64]]), ...vector([])]])),
    ...section(3, vector([unsignedLeb(0), unsignedLeb(0)])),
    ...section(5, vector([[0x01, ...unsignedLeb(1), ...unsignedLeb(1)]])),
    ...section(6, vector([global(I32, 0, op.i32(READS_AT)), global(I32, 0, op.i32(WRITES_AT)), global(I64, 1, op.i64(path.start[0])), global(I64, 1, op.i64(path.start[1]))])),
    ...section(7, vector([exported('memory', MEMORY, 0), exported('reads_at', GLOBAL, 0), exported('writes_at', GLOBAL, 1), exported('init', FUNCTION, 0), exported('step', FUNCTION, 1)])),
    ...section(10, vector([functionBody([]), step])),
  ]);
  return { bytes, sha: sha256(bytes), b64: bytes.toString('base64') };
}
