import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const G = 'crates/deep-show/gallery'
const TARGET = resolve(process.env.CARGO_TARGET_DIR ?? 'target')
const cargo = (args, env = {}) => {
  const ran = spawnSync('cargo', args, { stdio: 'inherit', env: { ...process.env, ...env } })
  if (ran.status !== 0) throw new Error(`cargo ${args.join(' ')}: exit ${ran.status}`)
}
const sha = (b) => createHash('sha256').update(b).digest('hex')
const V = { add: (a, b) => a.map((x, k) => x + b[k]), sub: (a, b) => a.map((x, k) => x - b[k]), mul: (a, s) => a.map((x) => x * s), len: (a) => Math.hypot(...a) }
const unit = (a) => V.mul(a, 1 / (V.len(a) || 1))
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const about = (axis, rad) => [...axis.map((x) => x * Math.sin(rad / 2)), Math.cos(rad / 2)]

class Model {
  verts = []
  tris = []
  tube(points, radii, colour, weigh, sides = 12, caps = true) {
    const rows = points.map((p, i) => {
      const along = unit(V.sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]))
      const side = unit(cross(along, Math.abs(along[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]))
      const up = cross(side, along)
      const base = this.verts.length
      for (let k = 0; k < sides; k++) {
        const a = (2 * Math.PI * k) / sides
        const n = V.add(V.mul(side, Math.cos(a)), V.mul(up, Math.sin(a)))
        this.verts.push({ p: V.add(p, V.mul(n, radii[i])), n, c: colour, w: weigh(i) })
      }
      return base
    })
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < sides; k++) {
      const [a, b, c, d] = [rows[i] + k, rows[i] + ((k + 1) % sides), rows[i + 1] + k, rows[i + 1] + ((k + 1) % sides)]
      this.face(a, b, c)
      this.face(b, d, c)
    }
    if (caps) for (const i of [0, points.length - 1]) {
      const n = unit(V.sub(points[i], points[i ? i - 1 : 1]))
      const base = this.verts.length
      this.verts.push({ p: points[i], n, c: colour, w: weigh(i) })
      for (let k = 0; k < sides; k++) this.verts.push({ ...this.verts[rows[i] + k], n })
      for (let k = 0; k < sides; k++) this.face(base, base + 1 + k, base + 1 + ((k + 1) % sides))
    }
  }
  ball(centre, radii, colour, bone, rings = 10, sides = 16) {
    const base = this.verts.length
    for (let r = 0; r <= rings; r++) for (let k = 0; k < sides; k++) {
      const [t, a] = [(Math.PI * r) / rings, (2 * Math.PI * k) / sides]
      const d = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)]
      this.verts.push({ p: d.map((x, j) => centre[j] + x * radii[j]), n: unit(d.map((x, j) => x / radii[j])), c: colour, w: [[bone, 1]] })
    }
    for (let r = 0; r < rings; r++) for (let k = 0; k < sides; k++) {
      const [a, b, c, d] = [base + r * sides + k, base + r * sides + ((k + 1) % sides), base + (r + 1) * sides + k, base + (r + 1) * sides + ((k + 1) % sides)]
      if (r) this.face(a, b, c)
      if (r < rings - 1) this.face(b, d, c)
    }
  }
  face(a, b, c) {
    const [p, q, r] = [a, b, c].map((i) => this.verts[i])
    const out = cross(V.sub(q.p, p.p), V.sub(r.p, p.p)).reduce((s, x, k) => s + x * (p.n[k] + q.n[k] + r.n[k]), 0)
    this.tris.push(...(out >= 0 ? [a, b, c] : [a, c, b]))
  }
  glb(joints, animations = {}, morphs = {}) {
    const json = { asset: { version: '2.0', generator: 'deepbuild example ladder' }, scene: 0, accessors: [], bufferViews: [], buffers: [] }
    const parts = []
    let at = 0
    const accessor = (rows, type, component = 5126, bounds = false) => {
      const flat = rows.flat()
      const size = component === 5121 ? 1 : 4
      const bytes = Buffer.alloc(Math.ceil((flat.length * size) / 4) * 4)
      flat.forEach((v, i) => (size === 1 ? bytes.writeUInt8(v, i) : component === 5125 ? bytes.writeUInt32LE(v, i * 4) : bytes.writeFloatLE(v, i * 4)))
      json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: flat.length * size })
      parts.push(bytes)
      at += bytes.length
      const entry = { bufferView: json.bufferViews.length - 1, componentType: component, count: rows.length, type }
      if (bounds) for (const [name, pick] of [['min', Math.min], ['max', Math.max]]) entry[name] = rows[0].map((_, k) => pick(...rows.map((r) => Math.fround(r[k]))))
      return json.accessors.push(entry) - 1
    }
    const names = joints.map((j) => j.name)
    const world = Object.fromEntries(joints.map((j) => [j.name, j.at]))
    const slots = this.verts.map((v) => [0, 1, 2, 3].map((k) => (v.w[k] ? names.indexOf(v.w[k][0]) : 0)))
    const attributes = {
      POSITION: accessor(this.verts.map((v) => v.p), 'VEC3', 5126, true),
      NORMAL: accessor(this.verts.map((v) => v.n), 'VEC3'),
      COLOR_0: accessor(this.verts.map((v) => v.c), 'VEC3'),
      JOINTS_0: accessor(slots, 'VEC4', 5121),
      WEIGHTS_0: accessor(this.verts.map((v) => [0, 1, 2, 3].map((k) => v.w[k]?.[1] ?? 0)), 'VEC4'),
    }
    const targets = Object.values(morphs).map((move) => ({ POSITION: accessor(this.verts.map(move), 'VEC3', 5126, true) }))
    json.nodes = joints.map((j) => {
      const children = joints.flatMap((c, i) => (c.parent === j.name ? [i] : []))
      return { name: j.name, translation: j.parent ? V.sub(j.at, world[j.parent]) : j.at, ...(children.length ? { children } : {}) }
    })
    json.nodes.push({ name: 'body', mesh: 0, skin: 0 })
    json.scenes = [{ nodes: [...joints.flatMap((j, i) => (j.parent ? [] : [i])), joints.length] }]
    json.materials = [{ name: 'body', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.6 }, doubleSided: true }]
    json.meshes = [{ name: 'body', primitives: [{ attributes, indices: accessor(this.tris.map((i) => [i]), 'SCALAR', 5125), material: 0, mode: 4, ...(targets.length ? { targets } : {}) }], ...(targets.length ? { extras: { targetNames: Object.keys(morphs) } } : {}) }]
    json.skins = [{ name: 'body', joints: names.map((_, i) => i), inverseBindMatrices: accessor(joints.map((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...V.mul(j.at, -1), 1]), 'MAT4') }]
    const clips = Object.entries(animations).map(([name, tracks]) => ({
      name,
      samplers: tracks.map((t) => ({ input: accessor(t.times.map((x) => [x]), 'SCALAR', 5126, true), output: accessor(t.values, t.path === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' })),
      channels: tracks.map((t, sampler) => ({ sampler, target: { node: names.indexOf(t.node), path: t.path } })),
    }))
    if (clips.length) json.animations = clips
    json.buffers = [{ byteLength: at }]
    const text = Buffer.from(JSON.stringify(json))
    const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
    const head = (...words) => { const b = Buffer.alloc(words.length * 4); words.forEach((w, i) => b.writeUInt32LE(w, i * 4)); return b }
    return Buffer.concat([head(0x46546c67, 2, 28 + padded.length + at), head(padded.length, 0x4e4f534a), padded, head(at, 0x004e4942), ...parts])
  }
}

const steps = (n, f) => Array.from({ length: n + 1 }, (_, k) => f(k / n))
const between = (a, b, n) => steps(n, (f) => V.add(V.mul(a, 1 - f), V.mul(b, f)))
const bend = (from, to, n) => (i) => { const f = Math.max(0, i / n - 0.75) * 2; return f ? [[from, 1 - f], [to, f]] : [[from, 1]] }
const spin = (node, axis, degrees, times) => ({ node, path: 'rotation', times, values: degrees.map((d) => about(axis, (d * Math.PI) / 180)) })

function lamp() {
  const m = new Model()
  const [steel, brass] = [[0.12, 0.3, 0.36], [0.8, 0.5, 0.12]]
  const at = { base: [0, 0, 0], lower: [0, 0.08, 0], upper: [0, 0.85, -0.12], head: [0, 1.6, 0.05] }
  m.tube([[0, 0, 0], [0, 0.03, 0], [0, 0.08, 0]], [0.34, 0.34, 0.26], steel, () => [['base', 1]], 24)
  m.tube(between(at.lower, at.upper, 8), Array(9).fill(0.045), brass, bend('lower', 'upper', 8))
  m.tube(between(at.upper, at.head, 8), Array(9).fill(0.045), brass, bend('upper', 'head', 8))
  m.ball(at.upper, [0.08, 0.08, 0.08], steel, 'upper')
  m.tube([-0.1, 0.02, 0.12, 0.38].map((z) => V.add(at.head, [0, 0, z])), [0.05, 0.1, 0.14, 0.26], steel, () => [['head', 1]], 24, false)
  m.ball(V.add(at.head, [0, 0, 0.2]), [0.1, 0.1, 0.1], [1, 0.9, 0.45], 'head')
  const parent = { base: null, lower: 'base', upper: 'lower', head: 'upper' }
  return m.glb(Object.keys(at).map((name) => ({ name, at: at[name], parent: parent[name] })))
}

function arm() {
  const m = new Model()
  const [orange, dark] = [[0.85, 0.32, 0.06], [0.14, 0.16, 0.2]]
  const at = { base: [0, 0, 0], upper: [0, 0.45, 0], fore: [0, 1.35, 0], hand: [0, 2.15, 0] }
  m.tube([[0, 0, 0], [0, 0.3, 0], [0, 0.45, 0]], [0.32, 0.28, 0.16], dark, () => [['base', 1]], 20)
  m.tube(between(at.upper, at.fore, 8), steps(8, (f) => 0.14 - 0.04 * f), orange, bend('upper', 'fore', 8), 16)
  m.tube(between(at.fore, at.hand, 8), steps(8, (f) => 0.1 - 0.03 * f), orange, bend('fore', 'hand', 8), 16)
  for (const joint of ['upper', 'fore', 'hand']) m.ball(at[joint], Array(3).fill(joint === 'hand' ? 0.09 : 0.15), dark, joint)
  for (const side of [-1, 1]) m.tube([[0, 0, 0], [0.2, 0.06, 0], [0.25, 0.22, 0], [0.21, 0.36, 0]].map(([x, y, z]) => V.add(at.hand, [side * x, y, z])), [0.045, 0.04, 0.035, 0.02], dark, () => [['hand', 1]], 8)
  const parent = { base: null, upper: 'base', fore: 'upper', hand: 'fore' }
  return m.glb(Object.keys(at).map((name) => ({ name, at: at[name], parent: parent[name] })))
}

const STRIDE = 0.4
function tortoise() {
  const m = new Model()
  const [green, shell, rim] = [[0.36, 0.5, 0.2], [0.42, 0.24, 0.1], [0.75, 0.55, 0.25]]
  const [height, length] = [0.36, 0.36]
  const hips = { leg_fl: [0.26, height, 0.3], leg_fr: [-0.26, height, 0.3], leg_bl: [0.26, height, -0.3], leg_br: [-0.26, height, -0.3] }
  const at = { root: [0, 0, 0], shell: [0, height, 0], neck: [0, 0.42, 0.42], head: [0, 0.62, 0.66], tail: [0, 0.34, -0.46], ...hips }
  m.ball([0, 0.4, 0], [0.42, 0.34, 0.54], shell, 'shell', 12, 20)
  m.ball([0, 0.36, 0], [0.47, 0.08, 0.59], rim, 'shell', 8, 24)
  for (const [x, z] of [[0, 0], [0, 0.26], [0, -0.26], [0.2, 0.1], [-0.2, 0.1], [0.2, -0.16], [-0.2, -0.16]]) m.ball([x, 0.4 + 0.33 * Math.sqrt(1 - (x / 0.42) ** 2 - (z / 0.54) ** 2), z], [0.09, 0.03, 0.09], rim, 'shell', 6, 10)
  m.tube(between([0, 0.38, 0.36], at.head, 6), steps(6, (f) => 0.11 - 0.02 * f), green, bend('neck', 'head', 6), 12)
  m.ball([0, 0.65, 0.74], [0.12, 0.11, 0.16], green, 'head')
  for (const x of [-0.08, 0.08]) m.ball([x, 0.7, 0.82], [0.028, 0.028, 0.028], [0.02, 0.02, 0.02], 'head', 6, 8)
  m.tube([[0, 0.34, -0.5], [0, 0.28, -0.66], [0, 0.25, -0.76]], [0.06, 0.035, 0.01], green, () => [['tail', 1]], 8)
  for (const [bone, [x, y, z]] of Object.entries(hips)) {
    m.tube([[x, y, z], [x, 0.15, z], [x, 0, z]], [0.11, 0.1, 0.12], green, () => [[bone, 1]], 12)
  }
  const joints = Object.keys(at).map((name) => ({ name, at: at[name], parent: name === 'root' ? null : name === 'head' ? 'neck' : name === 'neck' || name === 'tail' ? 'shell' : 'root' }))
  const times = steps(24, (f) => f)
  const walk = [{ node: 'root', path: 'translation', times: [0, 1], values: [[0, 0, 0], [0, 0, STRIDE]] }]
  const phase = { leg_fl: 0, leg_br: 0.25, leg_fr: 0.5, leg_bl: 0.75 }
  const DOWN = 0.75
  for (const [leg, start] of Object.entries(phase)) {
    const foot = times.map((t) => {
      const u = (((t - start) % 1) + 1) % 1
      const reach = STRIDE * DOWN
      if (u <= DOWN) return [reach / 2 - STRIDE * u, 0]
      const f = (u - DOWN) / (1 - DOWN)
      return [-reach / 2 + reach * (f * f * (3 - 2 * f)), 0.1 * Math.sin(Math.PI * f)]
    })
    const lean = foot.map(([z]) => Math.asin(z / length))
    walk.push({ node: leg, path: 'rotation', times, values: lean.map((a) => about([1, 0, 0], -a)) })
    walk.push({ node: leg, path: 'translation', times, values: lean.map((a, k) => [hips[leg][0], length * Math.cos(a) + foot[k][1], hips[leg][2]]) })
  }
  const bite = [spin('neck', [1, 0, 0], [0, 38, 0], [0, 0.25, 0.5]), spin('head', [1, 0, 0], [0, 22, 0], [0, 0.25, 0.5])]
  return m.glb(joints, { walk, bite })
}

const EEL = ['b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7']
function eel() {
  const m = new Model()
  const joints = EEL.map((name, k) => ({ name, at: [0.1 - 0.3 * k, 0, 0], parent: k ? EEL[k - 1] : null }))
  const [back, belly] = [[0.1, 0.34, 0.42], [0.75, 0.72, 0.4]]
  const tail = joints.at(-1).at[0] - 0.35
  const points = steps(40, (f) => [0.5 + (tail - 0.5) * f, 0, 0])
  const weigh = (i) => {
    const along = Math.max(0, Math.min(6.999, (0.1 - points[i][0]) / 0.3))
    const [k, f] = [Math.floor(along), along % 1]
    const w = Math.min(1, Math.max(0, (f - 0.5) * 2))
    return w ? [[EEL[k], 1 - w], [EEL[k + 1], w]] : [[EEL[k], 1]]
  }
  m.tube(points, steps(40, (f) => 0.02 + 0.17 * Math.sqrt(Math.min(1, f * 7)) * (1 - f) ** 0.6), back, weigh, 16)
  for (const v of m.verts) if (v.p[1] < -0.02) v.c = belly
  m.tube(steps(24, (f) => [-0.1 - 2 * f, 0.13 - 0.1 * f, 0]), steps(24, (f) => 0.05 * (1 - f * 0.6)), [0.95, 0.55, 0.15], (i) => { const k = Math.min(7, Math.max(0, Math.round((0.1 + 0.1 + (2 * i) / 24) / 0.3))); return [[EEL[k], 1]] }, 6)
  for (const z of [-0.1, 0.1]) m.ball([0.28, 0.08, z], [0.035, 0.035, 0.035], [0.98, 0.95, 0.8], 'b0', 6, 8)
  const gape = (v) => (v.p[0] > 0.15 ? [0, (v.p[1] < 0 ? -0.75 : 0.35) * (v.p[0] - 0.15), 0] : [0, 0, 0])
  return m.glb(joints, {}, { gape })
}

function step() {
  const rate = 48000
  const n = 3600
  const bytes = Buffer.alloc(44 + n * 2)
  bytes.write('RIFF', 0); bytes.writeUInt32LE(36 + n * 2, 4); bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36); bytes.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) bytes.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 110 * i) / rate) * Math.exp(-i / 500) * Math.min(1, i / 48)), 44 + i * 2)
  return bytes
}

const licence = (credit) => ({ id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit })
const LADDER = 'The example ladder.'
const box = (size, pos, material, more = {}) => ({ kind: 'mark.box@1', material, params: { size }, at: { pos }, ...more })
const ball = (size, pos, material) => ({ kind: 'mark.sphere@1', material, params: { size }, at: { pos } })
const paint = (base_color, roughness = 0.8) => ({ kind: 'material@1', params: { base_color: [...base_color, 1], roughness } })
const drive = (target, expr, vars) => ({ target, expr, vars })
const press = (label) => ({ kind: 'press', class: 'document', role: 'button', label, keys: { Space: 1 } })
const camera = (position, target, fov) => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 60 } })
const i32 = { type: 'i32' }
const f64 = { type: 'f64' }

const EXAMPLES = [
  {
    name: 'skin_01_lamp', model: lamp(), seed: 1, button: ['light', 'Light'], keys: [1, 3, 5],
    title: 'Lamp: light up when the moth crosses the middle',
    description: 'A desk lamp of four bones watches a moth. A driver turns its lower arm toward the moth and a look_at within limits keeps its head on it. Press Light as the moth crosses the middle; three catches win.',
    words: ['lamp', 'moth', 'look_at', 'bone', 'driver', 'skin', 'ladder'],
    camera: camera([1.1, 1.5, 4.6], [0, 0.85, 0.2], 40), top: [0.08, 0.1, 0.22], low: [0.3, 0.26, 0.36],
    items: {
      desk: box([3.6, 0.1, 2.6], [0, -0.05, 0.4], 'wood'),
      moth: ball([0.13, 0.13, 0.2], [0, 0.75, 1.1], 'pale'),
      wing_l: { ...ball([0.26, 0.03, 0.16], [0.14, 0.03, 0], 'wing'), parent: 'moth' },
      wing_r: { ...ball([0.26, 0.03, 0.16], [-0.14, 0.03, 0], 'wing'), parent: 'moth' },
      ...Object.fromEntries([1, 2, 3].map((n) => [`caught${n}`, ball([0.14, 0.14, 0.14], [0.75 + 0.22 * n, -0.2, 0.9], 'pale')])),
      wood: paint([0.4, 0.22, 0.11]), pale: paint([0.95, 0.88, 0.6]), wing: paint([0.75, 0.65, 0.85]),
    },
    subject: 'lamp', params: {}, writes: { x: f64, caught: i32, won: i32 },
    constraints: { watch: { owner: 'lamp#head', kind: 'look_at', target: 'moth', axis: [0, 0, 1], up: [0, 1, 0], limits: { yaw: [-60, 60], pitch: [-60, 60] } } },
    drivers: {
      fly: drive('items/moth/at/pos/0', 'x', { x: 'game.x' }),
      lean: drive('items/lamp#lower/at/rot/2', '-14 * x', { x: 'game.x' }),
      ...Object.fromEntries([1, 2, 3].map((n) => [`show${n}`, drive(`items/caught${n}/at/pos/1`, `0.28 * clamp(n - ${n - 1}, 0, 1) - 0.2`, { n: 'game.caught[0]' })])),
    },
  },
  {
    name: 'skin_02_arm', model: arm(), seed: 2, button: ['grab', 'Grab'], keys: [81 / 60, 241 / 60, 401 / 60],
    title: 'Arm: lift three parcels off the belt',
    description: 'A robot arm of four bones reaches for a grip point with a reach2, its elbow held to a pole. Its claw looks at the parcel, and a limit stops the wrist from following it too far. Press Grab as a parcel passes the claw; three parcels in the bin win.',
    words: ['robot', 'arm', 'reach2', 'limit', 'parcel', 'skin', 'ladder'],
    camera: camera([1.6, 2.3, 5.2], [0, 0.95, 0], 40), top: [0.55, 0.68, 0.8], low: [0.85, 0.87, 0.88],
    items: {
      floor: box([6, 0.1, 6], [0, -0.05, 0], 'concrete'),
      belt: box([0.7, 0.2, 4.4], [1.1, 0.1, 0], 'rubber'),
      parcel: box([0.36, 0.36, 0.36], [1.1, 0.38, 0], 'card'),
      bin: box([0.9, 0.3, 0.9], [-1.1, 0.15, 0], 'blue'),
      grip: ball([0.05, 0.05, 0.05], [1.1, 0.9, 0], 'rubber'),
      hint: ball([0.05, 0.05, 0.05], [0, 9, -1], 'rubber'),
      ...Object.fromEntries([1, 2, 3].map((n) => [`packed${n}`, box([0.24, 0.24, 0.24], [-1.4 + 0.3 * (n - 1), 0, 0.2], 'card')])),
      concrete: paint([0.55, 0.57, 0.6], 1), rubber: paint([0.1, 0.1, 0.12]), card: paint([0.72, 0.5, 0.27], 1), blue: paint([0.1, 0.3, 0.62]),
    },
    subject: 'arm', params: {}, writes: { carry: f64, z: f64, held: i32, gone: i32, packed: i32, won: i32 },
    constraints: {
      reach: { owner: 'arm#upper', kind: 'reach2', chain: ['arm#upper', 'arm#fore', 'arm#hand'], target: 'grip', pole: 'hint' },
      track: { owner: 'arm#hand', kind: 'look_at', target: 'parcel', axis: [0, 1, 0], up: [0, 0, 1] },
      wrist: { owner: 'arm#hand', kind: 'limit', rot: [[-35, 35], null, null] },
    },
    drivers: {
      grip_x: drive('items/grip/at/pos/0', '1.1 - 2.2 * c', { c: 'game.carry' }),
      grip_y: drive('items/grip/at/pos/1', '0.82 + 3 * c * (1 - c)', { c: 'game.carry' }),
      parcel_x: drive('items/parcel/at/pos/0', '1.1 - 2.2 * c * h', { c: 'game.carry', h: 'game.held[0]' }),
      parcel_y: drive('items/parcel/at/pos/1', '0.38 + 3 * h * c * (1 - c) - 5 * g', { c: 'game.carry', h: 'game.held[0]', g: 'game.gone[0]' }),
      parcel_z: drive('items/parcel/at/pos/2', 'z * (1 - h)', { z: 'game.z', h: 'game.held[0]' }),
      ...Object.fromEntries([1, 2, 3].map((n) => [`pack${n}`, drive(`items/packed${n}/at/pos/1`, `0.38 * clamp(n - ${n - 1}, 0, 1)`, { n: 'game.packed[0]' })])),
    },
  },
  {
    name: 'skin_03_tortoise', model: tortoise(), seed: 3, button: ['eat', 'Eat'], keys: [2.5, 5, 7.5], sound: step(),
    title: 'Tortoise: eat the three leaves along the path',
    description: 'A tortoise walks a curve by its own clip, its root moved along the path and each foot planting with a soft step. A bite clip plays on the neck and head only. Press Eat beside each leaf; three leaves win.',
    words: ['tortoise', 'walk', 'path', 'mask', 'footstep', 'skin', 'ladder'],
    camera: camera([0.4, 2.3, 5.6], [0.1, 0.35, 0], 42), top: [0.4, 0.62, 0.85], low: [0.86, 0.9, 0.85],
    items: {
      field: box([9, 0.1, 6], [0, -0.05, 0], 'grass'),
      path: { kind: 'curve@1', params: { points: [[-2.1, 0, 0.1], [2.1, 0, 0.1]], mode: 'bezier', handles: { in: [[0, 0, 0], [-1.4, 0, 0.5]], out: [[1.4, 0, 0.5], [0, 0, 0]] } } },
      ...Object.fromEntries([1, 2, 3].map((n) => [`leaf${n}`, ball([0.34, 0.06, 0.24], [-2.1 + n * 0.98 + 0.75, 0.06, [0.55, 0.55, 0.35][n - 1]], 'leaf')])),
      grass: paint([0.34, 0.44, 0.16], 1), leaf: paint([0.1, 0.55, 0.12]),
    },
    subject: 'tortoise', params: {}, writes: { chew: f64, first: i32, second: i32, third: i32, won: i32 },
    clips: { walk: { from_asset: { asset: 'model', animation: 'walk' } }, bite: { from_asset: { asset: 'model', animation: 'bite' } } },
    placements: {
      walking: { clip: 'walk', slots: { item: 'tortoise' }, start: '0s', order: 'a0', repeat: { count: 10, mode: 'wrap' }, root: { along: { curve: 'path' } }, plants: { bones: ['leg_fl', 'leg_fr', 'leg_bl', 'leg_br'], height: 0.37, speed: 0.15, min_gap: '0.4s' } },
      biting: { clip: 'bite', slots: { item: 'tortoise' }, start: '0s', order: 'a1', repeat: { count: 20, mode: 'wrap' }, only: ['tortoise#neck'] },
    },
    drivers: {
      bite: drive('placements/biting/influence', 'c', { c: 'game.chew' }),
      ...Object.fromEntries(['first', 'second', 'third'].map((word, k) => [`${word}_eaten`, drive(`items/leaf${k + 1}/at/pos/1`, '0.06 - n', { n: `game.${word}[0]` })])),
    },
  },
  {
    name: 'skin_04_eel', model: eel(), seed: 4, button: ['snap', 'Snap'], keys: [96 / 60, 246 / 60, 396 / 60],
    title: 'Eel: snap up three shrimp as they drift in',
    description: 'A logic item writes a turn for each of the eel\'s eight bones every step, so it swims in place. A morph target opens its mouth and points of light sit on its skinned surface. Press Snap as a shrimp reaches its mouth; three shrimp win.',
    words: ['eel', 'swim', 'pose', 'morph', 'points', 'skin', 'ladder'],
    camera: camera([0.1, 2.6, 3.6], [-0.1, 0, 0.1], 42), top: [0.02, 0.14, 0.24], low: [0.05, 0.3, 0.4],
    items: {
      seabed: box([9, 0.1, 6], [0, -0.75, 0], 'sand'),
      glow: { kind: 'mark.point@1', params: { size: 2, paint: { fill: { role: 'accent' } }, vertices: { of: 'eel' } } },
      shrimp: ball([0.22, 0.12, 0.12], [2.5, 0, 0], 'pink'),
      ...Object.fromEntries([1, 2, 3].map((n) => [`eaten${n}`, ball([0.18, 0.18, 0.18], [0.7 + 0.3 * n, -0.9, 0.9], 'pink')])),
      sand: paint([0.55, 0.47, 0.32], 1), pink: paint([0.95, 0.42, 0.36]),
    },
    subject: 'eel', params: { pose: { array: 'game.turns', bones: EEL, blend: 'replace' }, weights: { gape: 0 } },
    writes: { turns: { type: 'quat', count: 8 }, gape: f64, x: f64, gone: i32, eaten: i32, won: i32 },
    drivers: {
      open: drive('items/eel/params/weights/gape', 'g', { g: 'game.gape' }),
      drift: drive('items/shrimp/at/pos/0', 'x', { x: 'game.x' }),
      swallow: drive('items/shrimp/at/pos/1', '-5 * g', { g: 'game.gone[0]' }),
      ...Object.fromEntries([1, 2, 3].map((n) => [`count${n}`, drive(`items/eaten${n}/at/pos/1`, `0.33 * clamp(n - ${n - 1}, 0, 1) - 0.9`, { n: 'game.eaten[0]' })])),
    },
  },
]

function document(e, program) {
  const [control, label] = e.button
  const items = {
    cam: e.camera,
    sky: { kind: 'sky@1', params: { top: [...e.top, 1], low: [...e.low, 1], ambient_top: [0.6, 0.62, 0.68], ambient_low: [0.32, 0.3, 0.28] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, shadow: true }, at: { rot: [-48, 28, 0] } },
    ...e.items,
    [e.subject]: { kind: 'mesh.asset@1', params: { sha256: sha(e.model), node: { scene: 0 }, ...e.params } },
    game: { kind: 'logic@1', params: { program, reads: [control], writes: e.writes } },
  }
  const named = Object.fromEntries(Object.entries(items).map(([id, { kind, ...rest }], k) => [id, { id, kind, name: id.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()), order: `a${String(k).padStart(2, '0')}`, ...rest }]))
  const modules = { input: '^1', logic: '^1', ...(e.sound ? { media: '^1' } : {}), motion: '^1', scene3d: '^1' }
  const doc = {
    format: 1, profile: 'scene', title: e.title, description: e.description, size: [320, 180], seed: e.seed, camera: 'cam',
    transport: { span: '10s', frame_rate: [60, 1], ...(e.sound ? { sample_rate: 48000 } : {}) },
    requires: { modules }, controls: { [control]: press(label) }, items: named,
    ...Object.fromEntries(['clips', 'placements', 'constraints', 'drivers'].filter((k) => e[k]).map((k) => [k, e[k]])),
    ...(e.sound ? { spawns: { steps: { on: { list: `${e.subject}.plants` }, play: { src: { asset: sha(e.sound) }, in: 0, out: '0.075s' }, seed: e.seed } } } : {}),
    assets: {
      game_program: { sha256: program, license: licence(LADDER) },
      model: { sha256: sha(e.model), kind: 'mesh', license: licence(LADDER) },
      ...(e.sound ? { step_sound: { sha256: sha(e.sound), license: licence('The example ladder: one decaying sine.') } } : {}),
    },
  }
  const inline = new Set(['title', 'description', 'format', 'profile', 'size', 'seed', 'camera', 'transport', 'requires'])
  const row = (value) => JSON.stringify(value).replaceAll('":', '": ').replaceAll(/,(?=["[{\d-])/g, ', ')
  const text = Object.entries(doc).map(([key, value]) => inline.has(key)
    ? `  ${JSON.stringify(key)}: ${['title', 'description'].includes(key) ? JSON.stringify(value) : row(value)}`
    : `  ${JSON.stringify(key)}: {\n${Object.entries(value).map(([id, v]) => `    ${JSON.stringify(id)}: ${row(v)}`).join(',\n')}\n  }`)
  const out = `{\n${text.join(',\n')}\n}\n`
  if (JSON.stringify(JSON.parse(out)) !== JSON.stringify(doc)) throw new Error(`${e.name}: the written text reads back otherwise`)
  return out
}

function write(programs, goldens) {
  const whole = readFileSync(join(G, 'gallery.json'), 'utf8')
  const end = whole.indexOf('\n  ],\n  "guides"')
  const mine = whole.indexOf(',\n    {\n      "file": "skin_')
  const added = []
  for (const e of EXAMPLES) {
    const text = document(e, programs[e.name] ?? '0'.repeat(64))
    const lines = text.split('\n').length - 1 + readFileSync(join(G, `${e.name}.wat`), 'utf8').split('\n').length - 1
    writeFileSync(join(G, `${e.name}.json`), text)
    writeFileSync(join(G, `${e.name}.glb`), e.model)
    if (e.sound) writeFileSync(join(G, `${e.name}.wav`), e.sound)
    added.push({
      file: `${e.name}.json`, hash: sha(text), title: e.title, steps: 600, words: e.words, source: `${e.name}.wat`, name: e.name,
      golden: { step: 300, deep_hash: goldens[e.name]?.deep_hash ?? {}, frame: goldens[e.name]?.frame ?? '', regression_only: true },
      goal: { name: 'won', when: 'game.won' }, bot: { policy: { keys: { [e.button[0]]: e.keys.map((t) => [+t.toFixed(4), 1]) } } },
    })
    console.log(`${e.name}: ${lines} lines, model ${e.model.length} bytes`)
  }
  const entries = added.map((e) => `,\n${JSON.stringify(e, null, 2).replaceAll(/^/gm, '    ')}`).join('')
  writeFileSync(join(G, 'gallery.json'), whole.slice(0, mine < 0 ? end : mine) + entries + whole.slice(end))
}

function corpus(pictures) {
  const dir = mkdtempSync(join(tmpdir(), 'skin-ladder-'))
  const [gallery, evidence, home] = ['gallery', 'evidence', 'home'].map((d) => { mkdirSync(join(dir, d)); return join(dir, d) })
  const index = JSON.parse(readFileSync(join(G, 'gallery.json'), 'utf8'))
  writeFileSync(join(gallery, 'gallery.json'), JSON.stringify({ examples: index.examples.filter((e) => e.name?.startsWith('skin_')), guides: [], batches: index.batches }))
  for (const f of readdirSync(G)) if (f.startsWith('skin_')) copyFileSync(join(G, f), join(gallery, f))
  const doc = '01JD945D000000000000000001'
  const docs = EXAMPLES.map((e) => JSON.parse(readFileSync(join(G, `${e.name}.json`), 'utf8')))
  const scenario = { evidence, gallery, sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'agent alpha', process: { pid: 4100, start: 1000 } } }, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1000 }], panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [doc]: { panel: 'main' } }, calls: [{ call: 'corpus_run' }, { call: 'deep_kinds', op: 'coverage', part: 'skin' }] }
  const show = (calls) => {
    const ran = spawnSync(join(TARGET, 'debug', 'deep-show'), ['run'], { input: `${JSON.stringify({ ...scenario, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, env: { ...process.env, HOME: home } })
    if (ran.status !== 0) throw new Error(`deep-show run: ${ran.status} ${ran.stderr.slice(-2000)} ${ran.stdout.slice(0, 2000)}`)
    const answer = JSON.parse(ran.stdout.split('\n')[0])
    if (!answer.replies) throw new Error(JSON.stringify(answer).slice(0, 3000))
    return answer
  }
  const out = show(scenario.calls)
  if (pictures) EXAMPLES.forEach((e, k) => {
    const track = (out.replies[0].runs.find((r) => r.name === e.name)?.bot?.track ?? []).map((row) => ({ ...row, writer: 'you' }))
    const present = { call: 'deep_show', session: 'sess-alpha', doc, document: docs[k], include: ['issues'] }
    const still = (at) => ({ call: 'export', doc, out: join(dir, 'stills', `${e.name}-${at}`), video: { codec: 'png_seq' }, size: [960, 540], frame_rate: [60, 1], track, range: { still: { t: (at * 705600000) / 60 } } })
    const calls = [present, ...[90, 180, 300, 420, 540].map(still), { call: 'export', doc, out: join(dir, 'web', e.name), video: { codec: 'web' }, track }]
    try {
      show(calls).replies.forEach((reply, n) => console.log(`${e.name} ${n === 0 ? 'present' : n < 6 ? `still ${n}` : 'web'}: ${JSON.stringify(reply).slice(0, n === 0 || !['exported'].includes(reply.outcome) ? 1800 : 260)}`))
    } catch (error) { console.log(`${e.name} pictures: ${error.message}`) }
  })
  if (pictures) {
    const whole = docs[2]
    const without = {
      steps: (d) => { delete d.spawns },
      plants: (d) => { delete d.spawns; delete d.placements.walking.plants },
      influence: (d) => { delete d.drivers.bite },
      biting: (d) => { delete d.drivers.bite; delete d.placements.biting; delete d.clips.bite },
      placements: (d) => { delete d.drivers.bite; delete d.placements; delete d.clips; delete d.spawns },
    }
    for (const [name, cut] of Object.entries(without)) {
      const d = structuredClone(whole)
      cut(d)
      try {
        const [shown, web] = show([{ call: 'deep_show', session: 'sess-alpha', doc, document: d, include: ['issues'] }, { call: 'export', doc, out: join(dir, 'cut', name), video: { codec: 'web' }, track: [] }]).replies
        console.log(`tortoise without ${name}: ${shown.outcome}, web ${JSON.stringify(web).slice(0, 300)}`)
      } catch (error) { console.log(`tortoise without ${name}: ${error.message}`) }
    }
  }
  if (pictures && existsSync(join(dir, 'stills'))) cpSync(join(dir, 'stills'), 'skin-draft-stills', { recursive: true })
  console.log(`${docs.length} documents; coverage ${JSON.stringify(out.replies[1]).slice(0, 2500)}`)
  return out.replies[0]
}

const all = process.argv[2] === 'all'
if (all) {
  const target = join(TARGET, 'acceptance-545-wat')
  const assembler = join(target, 'debug', 'acceptance-545-wat')
  cargo(['build', '--frozen', '--manifest-path', 'tests/acceptance/545/wat/Cargo.toml'], { CARGO_TARGET_DIR: target })
  const ran = spawnSync(assembler, [G, ...EXAMPLES.map((e) => join(G, `${e.name}.wat`))], { encoding: 'utf8' })
  if (ran.status !== 0) throw new Error(`${assembler}: ${ran.error ?? ran.stderr}`)
}
const programs = Object.fromEntries(EXAMPLES.filter((e) => existsSync(join(G, `${e.name}.wasm`))).map((e) => [e.name, sha(readFileSync(join(G, `${e.name}.wasm`)))]))
write(programs, {})
if (all) {
  cargo(['build', '--frozen', '--bin', 'deep-show'])
  const first = corpus()
  if (!first.runs) throw new Error(JSON.stringify(first).slice(0, 3000))
  write(programs, Object.fromEntries(first.runs.map((r) => [r.name, r.golden])))
  let bad = 0
  for (const r of corpus(true).runs) {
    const parts = { seek: r.seek?.verdict, golden: r.golden?.verdict, bot: r.bot?.verdict, same_machine: r.determinism?.same_machine?.verdict }
    if (Object.values(parts).some((v) => v !== 'PASS')) bad++
    console.log(`${r.name}: played ${r.played}, ${JSON.stringify(parts)}, goal at ${r.bot?.step}; ${JSON.stringify(r.failures ?? []).slice(0, 1500)}`)
  }
  if (bad) throw new Error(`${bad} examples do not pass`)
}
