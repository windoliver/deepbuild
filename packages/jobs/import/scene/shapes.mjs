const SEGMENTS = 32;
const BASIS = { X: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], Y: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], Z: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };

function cube(size) {
  const h = size / 2;
  const points = [];
  for (let i = 0; i < 8; i++) points.push([i & 1 ? h : -h, i & 2 ? h : -h, i & 4 ? h : -h]);
  const faces = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
  return { points, counts: faces.map((f) => f.length), indices: faces.flat() };
}

function revolve(rings, axis, { bottomCap = false, topCap = false } = {}) {
  const [u, v, w] = BASIS[axis] ?? BASIS.Z;
  const points = [];
  const starts = rings.map(({ r, h }) => {
    const start = points.length;
    const n = r === 0 ? 1 : SEGMENTS;
    for (let j = 0; j < n; j++) {
      const a = (2 * Math.PI * j) / SEGMENTS;
      const c = r * Math.cos(a);
      const s = r * Math.sin(a);
      points.push([0, 1, 2].map((k) => c * u[k] + s * v[k] + h * w[k]));
    }
    return { start, single: r === 0 };
  });
  const counts = [];
  const indices = [];
  const at = (ring, j) => (starts[ring].single ? starts[ring].start : starts[ring].start + (j % SEGMENTS));
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < SEGMENTS; j++) {
      if (starts[i].single) { counts.push(3); indices.push(at(i, 0), at(i + 1, j + 1), at(i + 1, j)); } else if (starts[i + 1].single) { counts.push(3); indices.push(at(i, j), at(i, j + 1), at(i + 1, 0)); } else { counts.push(4); indices.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)); }
    }
  }
  if (bottomCap) { counts.push(SEGMENTS); for (let j = SEGMENTS - 1; j >= 0; j--) indices.push(at(0, j)); }
  if (topCap) { counts.push(SEGMENTS); for (let j = 0; j < SEGMENTS; j++) indices.push(at(rings.length - 1, j)); }
  return { points, counts, indices };
}

export function primitiveGeometry(type, get) {
  let shape;
  if (type === 'Cube') shape = cube(get('size') ?? 2);
  else if (type === 'Sphere') {
    const r = get('radius') ?? 1;
    const rings = [];
    for (let i = 0; i <= SEGMENTS / 2; i++) {
      const phi = (Math.PI * i) / (SEGMENTS / 2);
      rings.push({ r: i === 0 || i === SEGMENTS / 2 ? 0 : r * Math.sin(phi), h: -r * Math.cos(phi) });
    }
    shape = revolve(rings, 'Z');
  } else if (type === 'Cylinder') {
    const r = get('radius') ?? 1;
    const h = get('height') ?? 2;
    shape = revolve([{ r, h: -h / 2 }, { r, h: h / 2 }], get('axis') ?? 'Z', { bottomCap: true, topCap: true });
  } else {
    const r = get('radius') ?? 1;
    const h = get('height') ?? 2;
    shape = revolve([{ r, h: -h / 2 }, { r: 0, h: h / 2 }], get('axis') ?? 'Z', { bottomCap: true });
  }
  return { ...shape, leftHanded: false, normals: undefined };
}
