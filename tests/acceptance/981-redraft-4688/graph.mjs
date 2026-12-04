export const GRID = 13;
export const SPACING = 10;
export const SPUR = 3;
export const FAST = 3;
export const SLOW = 1;
export const VEHICLES = 50;
export const EDGES = 400;

const cells = [];
for (let j = 0; j < GRID - 1; j += 1) {
  for (let i = 0; i < GRID - 1; i += 1) if ((j * (GRID - 1) + i) % 18 < 11) cells.push([i, j]);
}
export const BAYS = cells.length;

const lines = [];
for (let j = 0; j < GRID; j += 1) {
  for (let i = 0; i < GRID - 1; i += 1) lines.push({ pts: [[SPACING * i, SPACING * j], [SPACING * (i + 1), SPACING * j]], speed: FAST });
}
for (let i = 0; i < GRID; i += 1) {
  for (let j = 0; j < GRID - 1; j += 1) lines.push({ pts: [[SPACING * i, SPACING * j], [SPACING * i, SPACING * (j + 1)]], speed: FAST });
}
for (const [i, j] of cells) lines.push({ pts: [[SPACING * i, SPACING * j], [SPACING * i + SPUR, SPACING * j + SPUR]], speed: SLOW });

const ids = lines.map((_, n) => `p${String(n + 1).padStart(3, '0')}`);

export const pathItems = () => Object.fromEntries(lines.map((l, n) => [ids[n], { kind: 'path@1', params: { verbs: ['M', 'L'], pts: l.pts.flat() } }]));

export const bayNames = cells.map((_, n) => `park.b${String(n + 1).padStart(2, '0')}`);

export const LANES = {
  graph: {
    paths: ids,
    two_way: ids,
    speed: Object.fromEntries(lines.map((l, n) => [ids[n], l.speed])),
    bays: Object.fromEntries(cells.map(([i, j], n) => [bayNames[n], [SPACING * i + SPUR, SPACING * j + SPUR]])),
  },
  vehicle: { length: 2, width: 1, gap: 0.5, speed: FAST, accel: 1, decel: 1 },
};

export function quickest(from, to) {
  const [ia, ja] = cells[from];
  const [ib, jb] = cells[to];
  return (2 * Math.hypot(SPUR, SPUR)) / SLOW + (SPACING * (Math.abs(ia - ib) + Math.abs(ja - jb))) / FAST;
}

export const pair = (k, i) => {
  const from = (i + k) % BAYS;
  return [from, (from + BAYS / 2) % BAYS];
};
