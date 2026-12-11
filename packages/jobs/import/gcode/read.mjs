export class Refused extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const READ = new Set(['G0', 'G1', 'G2', 'G3', 'G17', 'G18', 'G19', 'G20', 'G21', 'G90', 'G91', 'G92', 'M82', 'M83']);
const MOTION = { G0: 0, G1: 1, G2: 2, G3: 3 };
const PLANES = { G17: 'XY', G18: 'XZ', G19: 'YZ' };
const MODES = new Set(['G17', 'G18', 'G19', 'G20', 'G21', 'G90', 'G91', 'M82', 'M83']);
const WORD = /([A-Za-z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/y;
const INCH = 25.4;

function wordsOf(text) {
  const bare = text.replace(/\([^)]*\)/g, ' ').replace(/;.*$/, '').replace(/\*\d+\s*$/, '').trim();
  const words = [];
  let at = 0;
  while (at < bare.length) {
    if (/\s/.test(bare[at])) { at += 1; continue; }
    WORD.lastIndex = at;
    const m = WORD.exec(bare);
    if (!m) return { words, rest: bare.slice(at) };
    words.push([m[1].toUpperCase(), Number(m[2])]);
    at = WORD.lastIndex;
  }
  return { words, rest: '' };
}

const sweepOf = (from, to, clockwise) => {
  const turn = 2 * Math.PI;
  const d = ((((clockwise ? from - to : to - from) % turn) + turn) % turn);
  return d <= 1e-12 ? turn : d;
};

export function readGcode(text, plant) {
  const s = { unit: 1, relative: false, eRelative: false, plane: 'XY', motion: undefined, feed: undefined, e: 0, pos: { X: 0, Y: 0, Z: 0 }, offset: { X: 0, Y: 0, Z: 0 } };
  const rows = [];
  const unread = [];
  const lines = text.split('\n');
  const row = (line, kind, from, to) => rows.push({ line, kind, feed: s.feed, from, to });

  function target(axes) {
    const to = { ...s.pos };
    for (const a of ['X', 'Y', 'Z']) {
      if (axes[a] === undefined) continue;
      to[a] = s.relative ? s.pos[a] + axes[a] * s.unit : axes[a] * s.unit + s.offset[a];
    }
    return to;
  }
  function advance(axes) {
    if (axes.E === undefined) return 0;
    const e = s.eRelative ? s.e + axes.E : axes.E;
    const by = e - s.e;
    s.e = e;
    return by;
  }
  function linear(line, motion, axes) {
    const to = target(axes);
    const by = advance(axes);
    if (to.X === s.pos.X && to.Y === s.pos.Y && to.Z === s.pos.Z) return;
    row(line, motion === 0 ? 'rapid' : by > 0 ? 'extrude' : 'feed', s.pos, to);
    s.pos = to;
  }
  function arc(line, motion, axes, command) {
    if (s.plane !== 'XY') throw new Refused('gcode_arc_plane', `line ${line}: ${command} is an arc in the ${s.plane} plane (after ${s.plane === 'XZ' ? 'G18' : 'G19'}), and the import flattens arcs in the XY plane only`);
    const to = target(axes);
    const from = s.pos;
    const clockwise = motion === 2;
    let center;
    if (axes.I !== undefined || axes.J !== undefined) {
      center = { X: from.X + (axes.I ?? 0) * s.unit, Y: from.Y + (axes.J ?? 0) * s.unit };
    } else if (axes.R !== undefined) {
      const r = Math.abs(axes.R * s.unit);
      const dx = to.X - from.X;
      const dy = to.Y - from.Y;
      const chord = Math.hypot(dx, dy);
      if (chord === 0 || chord > 2 * r * (1 + 1e-9)) throw new Refused('gcode_arc_radius', `line ${line}: ${command}'s radius ${axes.R} can't reach its end ${chord === 0 ? 'at its start' : `${chord / s.unit} away`}`);
      const h = Math.sqrt(Math.max(0, r * r - (chord / 2) ** 2)) / chord;
      const side = (clockwise ? 1 : -1) * (axes.R < 0 ? -1 : 1);
      center = { X: from.X + dx / 2 + side * h * dy, Y: from.Y + dy / 2 - side * h * dx };
    } else {
      throw new Refused('gcode_arc_center', `line ${line}: ${command} names neither its center (I, J) nor its radius (R)`);
    }
    const a0 = Math.atan2(from.Y - center.Y, from.X - center.X);
    const a1 = Math.atan2(to.Y - center.Y, to.X - center.X);
    const sweep = sweepOf(a0, a1, clockwise);
    const n = Math.max(1, Math.ceil((sweep * 180) / Math.PI - 1e-9));
    const r0 = Math.hypot(from.X - center.X, from.Y - center.Y);
    const r1 = Math.hypot(to.X - center.X, to.Y - center.Y);
    const kind = advance(axes) > 0 ? 'extrude' : 'feed';
    let at = from;
    for (let k = 1; k <= n; k += 1) {
      const t = k / n;
      const a = a0 + (clockwise ? -sweep : sweep) * t;
      const r = r0 + (r1 - r0) * t;
      const next = k === n ? to : { X: center.X + r * Math.cos(a), Y: center.Y + r * Math.sin(a), Z: from.Z + (to.Z - from.Z) * t };
      row(line, kind, at, next);
      at = next;
    }
    s.pos = to;
  }

  lines.forEach((raw, i) => {
    const line = i + 1;
    const { words, rest } = wordsOf(raw.replace(/\r$/, '').replace(/^\s*N\d+/i, ''));
    const commands = words.filter(([l]) => l === 'G' || l === 'M' || l === 'T').map(([l, v]) => `${l}${v}`);
    const axes = Object.fromEntries(words.filter(([l]) => l !== 'G' && l !== 'M' && l !== 'T' && l !== 'N'));
    for (const c of commands) if (!READ.has(c)) unread.push({ line, command: c });
    if (rest && !commands.length) unread.push({ line, command: rest.split(/\s/)[0] });
    for (const c of commands) {
      if (c in PLANES) s.plane = PLANES[c];
      else if (c === 'G20') s.unit = plant === 'gcode_ignores_g20' ? 1 : INCH;
      else if (c === 'G21') s.unit = 1;
      else if (c === 'G90') s.relative = false;
      else if (c === 'G91') s.relative = true;
      else if (c === 'M82') s.eRelative = false;
      else if (c === 'M83') s.eRelative = true;
    }
    if (axes.F !== undefined) s.feed = (axes.F * s.unit) / 60000;
    if (commands.includes('G92')) {
      if (plant === 'gcode_ignores_g92') return;
      for (const a of ['X', 'Y', 'Z']) if (axes[a] !== undefined) s.offset[a] = s.pos[a] - axes[a] * s.unit;
      if (axes.E !== undefined) s.e = axes.E;
      return;
    }
    const motions = commands.filter((c) => c in MOTION);
    if (motions.length) s.motion = MOTION[motions.at(-1)];
    if (commands.some((c) => !(c in MOTION) && !MODES.has(c))) return;
    if (!['X', 'Y', 'Z', 'E', 'I', 'J', 'R'].some((a) => axes[a] !== undefined)) return;
    if (s.motion === undefined) {
      unread.push({ line, command: words.map(([l, v]) => `${l}${v}`).join(' ') });
      return;
    }
    const command = motions.at(-1) ?? `G${s.motion}`;
    if (s.motion >= 2) arc(line, s.motion, axes, command);
    else linear(line, s.motion, axes);
  });
  return { rows, unread };
}
