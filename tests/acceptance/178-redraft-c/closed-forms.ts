import { COS_CELLS, PHI_CELLS, cosEdge } from './quadrature.ts';

type V3 = [number, number, number];
export interface ClosedForm {
  name: string;
  at: (d: V3) => [number, number];
  masses: { name: string; mass: number; cells: [number, number] }[];
  total: number;
  light: number;
}
const RIM = 2 * Math.PI;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export const alphaOf = (roughness: number): number => roughness * roughness;

export function poleLobe(pole: 1 | -1, width: number): ClosedForm {
  const b = (width * width) / 2;
  const below = (t: number): number => ((t / (t + b)) * (2 + b)) / 2;
  const meanDistance = ((b * (2 + b)) / 2) * (Math.log((2 + b) / b) + b / (2 + b) - 1);
  const masses = Array.from({ length: COS_CELLS * PHI_CELLS }, (_, cell) => {
    const i = Math.floor(cell / PHI_CELLS); const edges = [1 - pole * cosEdge(i), 1 - pole * cosEdge(i + 1)] as const;
    return { name: `cell ${cell}`, mass: Math.abs(below(edges[1]) - below(edges[0])) / PHI_CELLS, cells: [cell, cell + 1] as [number, number] };
  });
  return {
    name: `a lobe ${width.toPrecision(3)} rad wide at the ${pole === 1 ? 'upper' : 'lower'} pole`, masses, total: 1, light: 1 - meanDistance / 2,
    at: ([x, y, z]) => {
      const t = pole * z > 0 ? (x * x + y * y) / (1 + pole * z) : 1 - pole * z;
      const pdf = (b * (2 + b)) / 2 / (t + b) ** 2 / RIM;
      return [pdf, pdf * (1 - t / 2)];
    },
  };
}

export function tiltedLobe(cosine: number, width: number): ClosedForm {
  const sine = Math.sqrt(1 - cosine * cosine);
  const below = (u: number): number => (1 + u / Math.sqrt(1 + u * u)) / 2;
  const density = (u: number): number => (1 + u * u) ** -1.5 / 2;
  const across = width * sine; const around = width / sine;
  const wholeZ = below((1 - cosine) / across) - below((-1 - cosine) / across); const wholePhi = below(Math.PI / around) - below(-Math.PI / around);
  const masses = Array.from({ length: COS_CELLS * PHI_CELLS }, (_, cell) => {
    const i = Math.floor(cell / PHI_CELLS); const j = cell % PHI_CELLS;
    const inZ = below((cosEdge(i + 1) - cosine) / across) - below((cosEdge(i) - cosine) / across);
    const inPhi = below(((j + 1) * (RIM / PHI_CELLS) - Math.PI) / around) - below((j * (RIM / PHI_CELLS) - Math.PI) / around);
    return { name: `cell ${cell}`, mass: (inZ * inPhi) / (wholeZ * wholePhi), cells: [cell, cell + 1] as [number, number] };
  });
  return {
    name: `a lobe ${width.toPrecision(3)} rad wide at cos θ ${cosine.toPrecision(3)}, φ 180°`, masses, total: 1, light: 0.5,
    at: ([x, y, z]) => {
      const phi = Math.atan2(y, x); const fromMiddle = phi < 0 ? phi + Math.PI : phi - Math.PI;
      const pdf = (density((z - cosine) / across) * density(fromMiddle / around)) / (across * around * wholeZ * wholePhi);
      return [pdf, pdf / 2];
    },
  };
}

export function microfacetReflection(roughness: number, viewDegrees: number): ClosedForm {
  const alpha = alphaOf(roughness); const vx = Math.sin(radians(viewDegrees)); const vz = Math.cos(radians(viewDegrees)); const steps = 1 << 16;
  const massAbove = (z: number): number => {
    let sum = 0;
    for (let k = 0; k < steps; k++) {
      const lean = vx * Math.cos((RIM * (k + 0.5)) / steps);
      const slope = (-lean + Math.sqrt(lean * lean + (vz + z) * (vz - z))) / (vz + z);
      sum += (slope * slope) / (alpha * alpha + slope * slope);
    }
    return sum / steps;
  };
  const masses = [];
  for (let i = COS_CELLS / 2; cosEdge(i) < vz - 1e-9; i++) masses.push({ name: `all above cos θ ${cosEdge(i)}`, mass: massAbove(cosEdge(i)), cells: [i * PHI_CELLS, COS_CELLS * PHI_CELLS] as [number, number] });
  const total = massAbove(0);
  return {
    name: `a microfacet reflection at roughness ${roughness}, view ${viewDegrees}°`, masses, total, light: 0.8 * total,
    at: ([x, y, z]) => {
      if (z <= 0) return [0, 0];
      const long = Math.hypot(x + vx, y, z + vz); const nh = Math.fround((z + vz) / long); const vh = (vx * (x + vx) + vz * (z + vz)) / long;
      const pdf = ((alpha * alpha) / (Math.PI * (nh * nh * (alpha * alpha - 1) + 1) ** 2)) * nh / (4 * vh);
      return [pdf, 0.8 * pdf];
    },
  };
}

export function roughRefraction(roughness: number, viewDegrees: number, ior: number): ClosedForm {
  const alpha = alphaOf(roughness); const vx = Math.sin(radians(viewDegrees)); const vz = Math.cos(radians(viewDegrees));
  const seen = 2 / (1 + Math.sqrt(1 + ((alpha * vx) / vz) ** 2));
  return {
    name: `a rough refraction at roughness ${roughness}, view ${viewDegrees}°, a step at cos θ ${(-vz / ior).toPrecision(4)}`, masses: [], total: 1, light: 0.8,
    at: ([x, y, z]) => {
      const [hx, hy, hz] = [-(vx + ior * x), -ior * y, -(vz + ior * z)]; const long = Math.hypot(hx, hy, hz);
      const nh = hz / long; const vh = (vx * hx + vz * hz) / long; const lh = -(x * hx + y * hy + z * hz) / long;
      if (nh <= 0 || vh <= 0 || lh <= 0) return [0, 0];
      const visible = (seen * vh * alpha * alpha) / (vz * Math.PI * (nh * nh * (alpha * alpha - 1) + 1) ** 2);
      const pdf = (visible * ior * ior * lh) / (vh - ior * lh) ** 2;
      return [pdf, 0.8 * pdf];
    },
  };
}

export function tiltedHemisphere(tiltDegrees: number): ClosedForm {
  const sine = Math.sin(radians(tiltDegrees)); const cosine = Math.cos(radians(tiltDegrees));
  const turnAt = (z: number): number => (Math.abs(z) === 1 ? (z < 0 ? 0 : Math.PI) : Math.acos(Math.min(1, Math.max(-1, (-cosine * z) / (sine * Math.sqrt(1 - z * z))))));
  const masses = Array.from({ length: COS_CELLS * PHI_CELLS }, (_, cell) => {
    const i = Math.floor(cell / PHI_CELLS); const j = Math.min(cell % PHI_CELLS, PHI_CELLS - 1 - (cell % PHI_CELLS));
    const [low, high] = [cosEdge(i), cosEdge(i + 1)]; const [from, to] = [(j * RIM) / PHI_CELLS, ((j + 1) * RIM) / PHI_CELLS];
    const within = (phi: number): number => Math.min(to, Math.max(from, phi)); const [whole, none] = [within(turnAt(low)), within(turnAt(high))];
    const partly = high * (none - whole) + Math.asin(sine * Math.sin(none)) - Math.asin(sine * Math.sin(whole));
    return { name: `cell ${cell}`, mass: ((high - low) * (whole - from) + partly) / RIM, cells: [cell, cell + 1] as [number, number] };
  });
  return { name: `a hemisphere tilted ${tiltDegrees}°, a step along its rim`, masses, total: 1, light: 0.5, at: ([x, , z]) => (sine * x + cosine * z > 0 ? [1 / RIM, 0.5 / RIM] : [0, 0]) };
}

export function throughF32(form: ClosedForm, directions: Float32Array): Float32Array {
  const out = new Float32Array((directions.length / 3) * 2);
  for (let k = 0; k * 3 < directions.length; k++) {
    const x = directions[k * 3]!; const y = directions[k * 3 + 1]!; const z = directions[k * 3 + 2]!; const long = Math.sqrt(x * x + y * y + z * z);
    const [pdf, light] = form.at([x / long, y / long, z / long]);
    out[k * 2] = pdf; out[k * 2 + 1] = light;
  }
  return out;
}
