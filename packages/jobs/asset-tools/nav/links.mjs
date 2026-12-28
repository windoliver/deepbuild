import { Refused, rotate } from './world.mjs';

const EPS = 1e-6;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const KIND = { walk: 0, jump: 1, drop: 2, wall: 3, gap: 4, ride: 5 };
const FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];

const down = (m, h) => Math.floor(m / h + EPS);
const up = (m, h) => Math.ceil(m / h - EPS);

export function settledLinks(links, radius, cell) {
  if (!links) return null;
  const wall = links.wall && { on: links.wall.on, rise: links.wall.rise, reach: links.wall.reach ?? radius + 0.5 };
  return { ...links, ...(wall ? { wall } : {}), span: links.span ?? 2 * radius + 3 * cell };
}

function hopper(grid, nodes, head) {
  const col = (i, k) => (i < 0 || k < 0 || i >= grid.width || k >= grid.depth ? -1 : k * grid.width + i);
  const free = (at, from, to) => grid.columns[at].every(([lo, hi]) => hi <= from || lo >= to);
  const clear = (a, b, n, [dx, dz], skipLanding) => {
    const [i, k] = nodes[a].col;
    const [f, g] = [nodes[a].floor, nodes[b].floor];
    const top = Math.max(f, g) + head;
    if (!free(col(i, k), f, top)) return false;
    for (let m = 1; m < n; m++) if (!free(col(i + m * dx, k + m * dz), Math.max(f, g), top)) return false;
    return skipLanding || free(col(i + n * dx, k + n * dz), g, top);
  };
  return { col, clear };
}

function ledges(g, grid, floors, index, p, links, hop, plant) {
  const { cell } = p;
  const h = grid.h;
  const rise = links.jump ? down(links.jump.rise, h) : -1;
  const fall = links.drop ? down(links.drop.fall, h) : -1;
  const step = up(p.climb, h);
  const out = [];
  g.nodes.forEach(({ col: [i, k], floor }, a) => {
    for (const d of STEPS) {
      const stride = cell * Math.hypot(d[0], d[1]);
      for (let n = 1; n * stride <= links.span + EPS; n++) {
        const at = hop.col(i + n * d[0], k + n * d[1]);
        if (at < 0) break;
        const apart = floors[at].filter((f) => Math.abs(f - floor) > step);
        if (!apart.length) continue;
        const to = apart.reduce((best, f) => (Math.abs(f - floor) < Math.abs(best - floor) ? f : best));
        const r = to - floor;
        const kind = r > 0 && r <= rise ? 'jump' : r < 0 && -r <= fall ? 'drop' : null;
        const b = index.get(`${i + n * d[0]},${k + n * d[1]},${to}`);
        if (kind && hop.clear(a, b, n, d, plant === 'skip_landing_clearance')) {
          out.push({ a, b, dx: n * d[0], dz: n * d[1], rise: r, kind: KIND[kind] });
          if (kind === 'drop' && plant === 'drop_both_ways') out.push({ a: b, b: a, dx: -n * d[0], dz: -n * d[1], rise: -r, kind: KIND.drop });
        }
        break;
      }
    }
  });
  return out;
}

const reachOf = (arc, gravity, presses, dy) => {
  const peak = presses * arc.height;
  if (peak < dy) return -Infinity;
  const climb = Math.sqrt((2 * arc.height) / gravity);
  return arc.speed * (presses * climb + Math.sqrt((2 * (peak - dy)) / gravity));
};

function gaps(g, grid, floors, index, p, links, hop, gravity, plant) {
  const { cell, capsule } = p;
  const h = grid.h;
  const arc = links.jump.arc;
  const rise = down(links.jump.rise, h);
  const fall = links.drop ? down(links.drop.fall, h) : 0;
  const most = 1 + (plant === 'no_air_jump' ? 0 : arc.air_jumps ?? 0);
  const farthest = reachOf(arc, gravity, most, -fall * h);
  const raw = grid.columns.map((spans) => spans.map((s) => s[1]));
  const out = [];
  g.nodes.forEach(({ col: [i, k], floor }, a) => {
    for (const d of STEPS) {
      const stride = cell * Math.hypot(d[0], d[1]);
      let edge = 0;
      for (let n = 1; edge === 0 || (n - edge) * stride <= farthest; n++) {
        const at = hop.col(i + n * d[0], k + n * d[1]);
        if (at < 0) break;
        if (!edge && !raw[at].some((f) => Math.abs(f - floor) <= grid.climb)) edge = n;
        if (!edge && n * stride > links.span + EPS) break;
        if (!edge || n * stride <= links.span + EPS) continue;
        const to = floors[at].filter((f) => f - floor <= rise && floor - f <= fall).sort((x, y) => Math.abs(x - floor) - Math.abs(y - floor))[0];
        if (to === undefined) continue;
        let landing = edge;
        while (!raw[hop.col(i + landing * d[0], k + landing * d[1])].some((f) => Math.abs(f - to) <= grid.climb)) landing++;
        const across = (landing - edge) * stride + 2 * capsule.radius;
        let presses = 0;
        for (let q = 1; q <= most && !presses; q++) if (across <= reachOf(arc, gravity, q, (to - floor) * h)) presses = q;
        const b = index.get(`${i + n * d[0]},${k + n * d[1]},${to}`);
        if (presses && hop.clear(a, b, n, d, false)) out.push({ a, b, dx: n * d[0], dz: n * d[1], rise: to - floor, kind: KIND.gap, presses });
        break;
      }
    }
  });
  return out;
}

function walls(g, grid, solids, p, links, plant) {
  const { cell } = p;
  const h = grid.h;
  const [lo, hi] = [up(links.wall.rise[0], h), down(links.wall.rise[1], h)];
  const reach = links.wall.reach;
  const centre = ({ i, k, floor }) => [(i + 0.5) * cell, floor * h, (k + 0.5) * cell];
  const out = [];
  for (const [shape, id] of links.wall.on.entries()) {
    const mine = solids.filter((s) => s.body === id);
    if (!mine.length) throw new Refused(`wall.on names ${id}, which is no static body of the world`);
    const odd = mine.find((s) => s.kind !== 'box');
    if (odd) throw new Refused(`wall.on names ${id}, whose shape ${odd.shape} is a ${odd.kind}: wall links climb boxes`);
    for (const box of mine) {
      const back = [-box.q[0], -box.q[1], -box.q[2], box.q[3]];
      const local = (v) => rotate(back, [v[0] - box.pos[0], v[1] - box.pos[1], v[2] - box.pos[2]]);
      const normal = ([axis, sign]) => rotate(box.q, [0, 1, 2].map((c) => (c === axis ? sign : 0)));
      const top = FACES.map((f, n) => [normal(f)[1], n]).sort((x, y) => y[0] - x[0])[0][1];
      const upAxis = FACES[top][0];
      const across = [0, 1, 2].filter((c) => c !== upAxis);
      const topY = box.pos[1] + [0, 1, 2].reduce((s, c) => s + Math.abs(rotate(box.q, [0, 1, 2].map((e) => (e === c ? 1 : 0)))[1]) * box.sizes[c], 0);
      const onTop = [];
      g.nodes.forEach((node, b) => {
        const q = local(centre(node));
        if (Math.abs(node.floor * h - topY) <= h + EPS && across.every((c) => Math.abs(q[c]) <= box.sizes[c] + EPS)) onTop.push(b);
      });
      if (!onTop.length) continue;
      g.nodes.forEach((node, a) => {
        const q = local(centre(node));
        FACES.forEach(([axis, sign], face) => {
          if (axis === upAxis || Math.abs(normal([axis, sign])[1]) > EPS) return;
          const gap = sign * q[axis] - box.sizes[axis];
          const side = across.find((c) => c !== axis);
          if (gap <= 0 || gap > reach + EPS || Math.abs(q[side]) > box.sizes[side] + EPS) return;
          let best = -1;
          let bestAway = Infinity;
          for (const b of onTop) {
            const r = g.nodes[b].floor - node.floor;
            if (r < lo || r > hi) continue;
            const away = (g.nodes[b].i - node.i) ** 2 + (g.nodes[b].k - node.k) ** 2;
            if (away < bestAway) [best, bestAway] = [b, away];
          }
          if (best < 0) return;
          const t = g.nodes[best];
          out.push({ a, b: best, dx: t.i - node.i, dz: t.k - node.k, rise: t.floor - node.floor, kind: KIND.wall, face: plant === 'wall_face_of_top' ? top : face, shape });
        });
      });
    }
  }
  return out;
}

function nodeUnder(g, grid, p, [x, y, z]) {
  let best = -1;
  let bestAway = Infinity;
  g.nodes.forEach((n, at) => {
    if (Math.abs(n.floor * grid.h - y) > p.climb + grid.h + EPS) return;
    const dx = Math.max(n.i * p.cell - x, 0, x - (n.i + 1) * p.cell);
    const dz = Math.max(n.k * p.cell - z, 0, z - (n.k + 1) * p.cell);
    const away = dx * dx + dz * dz;
    if (away <= p.capsule.radius ** 2 + EPS && away < bestAway) [best, bestAway] = [at, away];
  });
  return best;
}

function rides(g, grid, p, links, bodies) {
  const out = [];
  links.ride.forEach((r, n) => {
    const b = bodies?.[r.platform];
    if (b?.kind !== 'kinematic' || typeof b.follow !== 'string') throw new Refused(`links.ride[${n}] rides ${r.platform}, which is no kinematic body with a follow channel`);
    const [a, z] = r.ends.map((end, e) => {
      const at = nodeUnder(g, grid, p, end);
      if (at < 0) throw new Refused(`links.ride[${n}]'s end ${e} at ${JSON.stringify(end)} lies over no node of the graph`);
      return at;
    });
    if (a === z) throw new Refused(`links.ride[${n}]'s two ends lie over one node, ${a}`);
    for (const [from, to] of [[a, z], [z, a]]) {
      const [s, t] = [g.nodes[from], g.nodes[to]];
      out.push({ a: from, b: to, dx: t.i - s.i, dz: t.k - s.k, rise: t.floor - s.floor, kind: KIND.ride, shape: n });
    }
  });
  return out;
}

export function typedLinks(g, grid, floors, solids, p, links, gravity, plant, bodies) {
  const index = new Map(g.nodes.map((n, at) => [`${n.col[0]},${n.col[1]},${n.floor}`, at]));
  const hop = hopper(grid, g.nodes, up(p.capsule.height, grid.h));
  const typed = [
    ...(links.jump || links.drop ? ledges(g, grid, floors, index, p, links, hop, plant) : []),
    ...(links.jump?.arc ? gaps(g, grid, floors, index, p, links, hop, gravity, plant) : []),
    ...(links.wall ? walls(g, grid, solids, p, links, plant) : []),
    ...(links.ride?.length ? rides(g, grid, p, links, bodies) : []),
  ];
  const seen = new Set(g.links.map((l) => `${l.a},${l.b}`));
  const all = [...g.links.map((l) => ({ ...l, kind: KIND.walk })), ...typed.filter((l) => !seen.has(`${l.a},${l.b}`) && seen.add(`${l.a},${l.b}`))];
  return all.sort((x, y) => x.a - y.a || x.b - y.b);
}
