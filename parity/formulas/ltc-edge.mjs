export const tolerance = 1e-4;
export const source = 'The irradiance of a polygonal Lambertian emitter (Lambert 1760; Arvo 1995), the edge integral linearly transformed cosines reduce to for a diffuse surface (Heitz et al. 2016): half the sum over the polygon\'s edges, clipped to the surface\'s hemisphere, of each edge\'s angle times its normal\'s cosine with the surface normal';
const sub = (a, b) => a.map((v, i) => v - b[i]);
const add = (a, b) => a.map((v, i) => v + b[i]);
const scale = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => scale(a, 1 / Math.hypot(...a));
function frame(random) {
  const yaw = 2 * Math.PI * random();
  const tilt = (Math.PI / 3) * random();
  const right = [Math.cos(yaw), Math.sin(yaw), 0];
  const up = [-Math.sin(yaw) * Math.cos(tilt), Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt)];
  return [right, up];
}
export function input(random) {
  const centre = [2 * random() - 1, 2 * random() - 1, 0.5 + 2.5 * random()];
  const [right, up] = frame(random);
  const normal = unit([random() - 0.5, random() - 0.5, 0.3 + random()]);
  return [...centre, ...scale(right, 0.1 + 0.9 * random()), ...scale(up, 0.1 + 0.9 * random()), 0, 0, 0, ...normal];
}
export function reference(i) {
  const [c, r, u, p, n] = [0, 3, 6, 9, 12].map((k) => i.slice(k, k + 3));
  const centre = sub(c, p);
  const corners = [sub(sub(centre, r), u), sub(add(centre, r), u), add(add(centre, r), u), add(sub(centre, r), u)];
  const clipped = [];
  corners.forEach((a, k) => {
    const b = corners[(k + 1) % 4];
    const [da, db] = [dot(a, n), dot(b, n)];
    if (da > 0) clipped.push(a);
    if (da > 0 !== db > 0) clipped.push(add(a, scale(sub(b, a), da / (da - db))));
  });
  let sum = 0;
  clipped.forEach((a, k) => {
    const [x, y] = [unit(a), unit(clipped[(k + 1) % clipped.length])];
    const normal = cross(x, y);
    const length = Math.hypot(...normal);
    if (length > 0) sum += Math.acos(Math.max(-1, Math.min(1, dot(x, y)))) * (dot(normal, n) / length);
  });
  return [0.5 * Math.abs(sum)];
}
