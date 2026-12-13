import { describe, expect, it } from 'vitest';
import { AC, convolved, equirectDir, radiance, runEnv, shBasis, useTemp, writeFile } from './helpers.ts';

const FACES = [
  { name: '+x', axis: 0, sign: 1, color: [1, 0, 0] },
  { name: '-x', axis: 0, sign: -1, color: [0, 1, 0] },
  { name: '+y', axis: 1, sign: 1, color: [0, 0, 1] },
  { name: '-y', axis: 1, sign: -1, color: [1, 1, 0] },
  { name: '+z', axis: 2, sign: 1, color: [1, 1, 1] },
  { name: '-z', axis: 2, sign: -1, color: [0, 0, 0] },
] as const;

function faceOf(d: number[]): (typeof FACES)[number] {
  const a = d.map(Math.abs);
  const axis = a[0]! >= a[1]! && a[0]! >= a[2]! ? 0 : a[1]! >= a[2]! ? 1 : 2;
  return FACES.find((f) => f.axis === axis && Math.sign(d[axis]!) === f.sign)!;
}

function cpuCubeProjection(n: number): number[][] {
  const l = Array.from({ length: 9 }, () => [0, 0, 0]);
  let total = 0;
  for (const f of FACES) {
    const [u, v] = [0, 1, 2].filter((k) => k !== f.axis);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const p = [0, 0, 0];
      p[f.axis] = f.sign;
      p[u!] = ((i + 0.5) / n) * 2 - 1;
      p[v!] = ((j + 0.5) / n) * 2 - 1;
      const r2 = p[0]! * p[0]! + p[1]! * p[1]! + p[2]! * p[2]!;
      const w = (4 / (n * n)) / (r2 * Math.sqrt(r2));
      const b = shBasis(p.map((c) => c / Math.sqrt(r2)));
      for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) l[k]![c]! += f.color[c]! * b[k]! * w;
      total += w;
    }
  }
  return convolved(l, (4 * Math.PI) / total);
}

function within(got: number[][], want: number[][], what: string): void {
  for (let c = 0; c < 3; c++) {
    const scale = Math.abs(want[0]![c]!);
    for (let k = 0; k < 9; k++) {
      const tolerance = 0.01 * Math.max(Math.abs(want[k]![c]!), scale);
      expect(Math.abs(got[k]![c]! - want[k]![c]!), `${what}: coefficient ${k} channel ${'RGB'[c]} is ${got[k]![c]}, the CPU projection ${want[k]![c]} (within 1%)`).toBeLessThanOrEqual(tolerance);
    }
  }
}

const face = (color: readonly number[]) => (): number[] => [...color];

describe(`${AC[6]} a six-face cube set: nine irradiance coefficients as the CPU projection and as its equirectangular twin, a face of another size refused`, () => {
  const temp = useTemp();
  const reference = cpuCubeProjection(512);

  it(`${AC[6]} uniform faces +x red, −x green, +y blue, −y yellow, +z white, −z black give nine coefficients within 1% of a CPU projection weighted by solid angle`, () => {
    const dir = temp();
    const paths = FACES.map((f) => writeFile(dir, `face${f.name}.hdr`, radiance(64, 64, face(f.color))));
    const got = runEnv(['cube', ...paths]);
    expect(got['refused'], `the cube set is read: ${JSON.stringify(got['refused'])}`).toBeUndefined();
    within(got['sh9'] as number[][], reference, 'the cube set');
  });

  it(`${AC[6]} the same scene as an equirectangular image gives the same coefficients within 1%`, () => {
    const dir = temp();
    const [w, h, sub] = [1024, 512, 4];
    const pixel = (x: number, y: number): number[] => {
      const sum = [0, 0, 0];
      for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
        const c = faceOf(equirectDir(x * sub + i, y * sub + j, w * sub, h * sub)).color;
        for (let k = 0; k < 3; k++) sum[k]! += c[k]! / (sub * sub);
      }
      return sum;
    };
    const path = writeFile(dir, 'cube-scene-equirect.hdr', radiance(w, h, pixel));
    const cube = runEnv(['cube', ...FACES.map((f) => writeFile(dir, `face${f.name}.hdr`, radiance(64, 64, face(f.color))))]);
    const flat = runEnv(['sh9', path]);
    expect(flat['unread'], 'cube-scene-equirect.hdr is read').toBeUndefined();
    within(flat['sh9'] as number[][], cube['sh9'] as number[][], 'cube-scene-equirect.hdr against the cube set');
  });

  it(`${AC[6]} a face whose size differs from the others is refused, naming the face`, () => {
    const dir = temp();
    const paths = FACES.map((f) => writeFile(dir, `face${f.name}.hdr`, radiance(f.name === '+y' ? 32 : 64, f.name === '+y' ? 32 : 64, face(f.color))));
    const got = runEnv(['cube', ...paths]);
    expect(got['refused'], 'the cube set with a 32 px +y face is refused').toEqual(expect.any(String));
    expect(got['refused'] as string, 'the refusal names the face +y').toContain('+y');
  });
});
