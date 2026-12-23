import { areaOf, facesOf, sub } from './levels.mjs';
import { cross, dot } from './parts.mjs';

const LEVEL = 0.999999;
const STRAY = 0.001;
const areaIn = (faces) => faces.reduce((s, face) => s + areaOf(face), 0);
const facing = ([a, b, c]) => {
  const n = cross(sub(b, a), sub(c, a));
  const long = Math.hypot(...n);
  return long ? n.map((x) => x / long) : [0, 1, 0];
};

export function shared({ attributes, order, ...rest }) {
  const names = Object.keys(attributes);
  const at = new Map();
  const kept = [];
  const to = attributes.POSITION.map((_, v) => {
    const key = names.map((name) => attributes[name][v].map(Math.fround)).join();
    if (!at.has(key)) at.set(key, kept.push(v) - 1);
    return at.get(key);
  });
  return { ...rest, attributes: Object.fromEntries(names.map((name) => [name, kept.map((v) => attributes[name][v])])), order: order.map((v) => to[v]) };
}

export function isFlatShaded(p) {
  const { NORMAL } = p.attributes;
  if (!NORMAL) return false;
  const faces = facesOf([p]);
  const off = faces.filter((face, i) => [0, 1, 2].some((k) => dot(NORMAL[p.order[3 * i + k]], facing(face)) < LEVEL));
  return areaIn(off) <= STRAY * areaIn(faces);
}

export function flatShaded({ attributes, order, ...rest }) {
  const NORMAL = facesOf([{ attributes, order }]).map(facing).flatMap((n) => [n, n, n]);
  return shared({ ...rest, attributes: { ...Object.fromEntries(Object.entries(attributes).map(([name, rows]) => [name, order.map((v) => rows[v])])), NORMAL }, order: order.map((_, i) => i) });
}
