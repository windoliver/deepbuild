export const tolerance = 1e-5;
export const source = 'Physically based sky transmittance (Bruneton and Neyret 2008; Hillaire 2020): exponential Rayleigh and Mie densities and a tent of ozone, integrated along the ray to the atmosphere\'s top, here by Simpson\'s rule on 200,000 steps';
const GROUND = 6_360_000;
const TOP = GROUND + 60_000;
const RAYLEIGH = [5.8e-6, 13.56e-6, 33.1e-6];
const OZONE = [0.65e-6, 1.881e-6, 0.085e-6];
function extinction(h) {
  const r = Math.exp(-h / 8000);
  const m = Math.exp(-h / 1200);
  const o = Math.max(0, 1 - Math.abs(h - 25_000) / 15_000);
  return [0, 1, 2].map((k) => RAYLEIGH[k] * r + (3.996e-6 + 4.4e-6) * m + OZONE[k] * o);
}
export const input = (random) => [50_000 * random(), 0.02 + 0.98 * random()];
export function reference([altitude, mu]) {
  const r = GROUND + altitude;
  const length = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + TOP * TOP);
  const steps = 200_000;
  const dx = length / steps;
  const tau = [0, 0, 0];
  for (let i = 0; i <= steps; i += 1) {
    const s = dx * i;
    const w = (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2) / 3;
    const e = extinction(Math.sqrt(r * r + 2 * r * mu * s + s * s) - GROUND);
    for (let k = 0; k < 3; k += 1) tau[k] += w * e[k] * dx;
  }
  return tau.map((t) => Math.exp(-t));
}
