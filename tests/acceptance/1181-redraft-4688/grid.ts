export type Part = Record<string, string | number>;

export const V_RMS = 230;
export const HZ = 50;
export const R_SOURCE = 0.05;
export const R_FEED = 0.02;
export const LAMP_W = 100;
export const HEATER_W = 2000;
export const RUNG_NODES = 62;

const rung = (j: number): string => `l${j}`;

export const NODES: string[] = ['n', 's', ...Array.from({ length: RUNG_NODES }, (_, j) => rung(j))];

export const PARTS: Part[] = [
  { id: 'mains', kind: 'source_ac', from: 'n', to: 's', v_rms: V_RMS, f: HZ, r_internal: R_SOURCE },
  { id: 'main_fuse', kind: 'fuse', from: 's', to: rung(0), rating: 63, curve: 'slow' },
  ...Array.from({ length: RUNG_NODES - 1 }, (_, k) => ({ id: `feed${k + 1}`, kind: 'resistor', from: rung(k), to: rung(k + 1), r: R_FEED })),
  ...Array.from({ length: RUNG_NODES }, (_, j) => ({ id: `lamp${j}`, kind: 'load', from: rung(j), to: 'n', p_rated: LAMP_W, v_rated: V_RMS })),
  { id: 'heater', kind: 'load', from: rung(RUNG_NODES - 1), to: 'n', p_rated: HEATER_W, v_rated: V_RMS },
  { id: 'meter', kind: 'meter', on: 'mains' },
  { id: 'lead', kind: 'wire', part: 'main_fuse', length: 10, area: 2.5, material: 'copper' },
];

export const index = (id: string): number => {
  const at = PARTS.findIndex((p) => p.id === id);
  if (at < 0) throw Error(`no part ${id}`);
  return at;
};

function gauss(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[pivot]![c]!)) pivot = r;
    [a[c], a[pivot]] = [a[pivot]!, a[c]!];
    [b[c], b[pivot]] = [b[pivot]!, b[c]!];
    for (let r = c + 1; r < n; r++) {
      const f = a[r]![c]! / a[c]![c]!;
      if (f === 0) continue;
      for (let k = c; k < n; k++) a[r]![k] = a[r]![k]! - f * a[c]![k]!;
      b[r] = b[r]! - f * b[c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r]!;
    for (let k = r + 1; k < n; k++) sum -= a[r]![k]! * x[k]!;
    x[r] = sum / a[r]![r]!;
  }
  return x;
}

export function rmsCurrents(): Record<string, number> {
  const n = RUNG_NODES;
  const a = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  const lamp = LAMP_W / (V_RMS * V_RMS);
  const heater = HEATER_W / (V_RMS * V_RMS);
  a[0]![0] = a[0]![0]! + 1 / R_SOURCE;
  b[0] = V_RMS / R_SOURCE;
  for (let k = 1; k < n; k++) {
    const gf = 1 / R_FEED;
    a[k - 1]![k - 1] = a[k - 1]![k - 1]! + gf;
    a[k]![k] = a[k]![k]! + gf;
    a[k - 1]![k] = a[k - 1]![k]! - gf;
    a[k]![k - 1] = a[k]![k - 1]! - gf;
  }
  for (let j = 0; j < n; j++) a[j]![j] = a[j]![j]! + lamp;
  a[n - 1]![n - 1] = a[n - 1]![n - 1]! + heater;
  const v = gauss(a, b);
  const out: Record<string, number> = {};
  out['mains'] = (V_RMS - v[0]!) / R_SOURCE;
  out['main_fuse'] = out['mains'];
  for (let k = 1; k < n; k++) out[`feed${k}`] = (v[k - 1]! - v[k]!) / R_FEED;
  for (let j = 0; j < n; j++) out[`lamp${j}`] = v[j]! * lamp;
  out['heater'] = v[n - 1]! * heater;
  return out;
}
