import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { WINDOW } from './runtime.mjs';

const list = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isRect = (rect) => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite) && rect[2] >= 0 && rect[3] >= 0;
const EPSILON = 0.5;

export const JIT_ENTITLEMENTS = ['com.apple.security.cs.allow-jit', 'com.apple.security.cs.allow-unsigned-executable-memory', 'com.apple.security.cs.disable-executable-page-protection'];

export function flatten(tree) {
  const nodes = [];
  (function walk(node) {
    if (typeof node === 'string') { nodes.push({ kind: 'text', text: node, children: [] }); return; }
    if (!isObject(node)) return;
    nodes.push(node);
    list(node.children).forEach(walk);
  })(tree);
  return nodes;
}

export const textsOf = (tree) => flatten(tree).map((node) => node.text).filter((text) => typeof text === 'string');
export const nodeCount = (node) => 1 + list(node?.children).reduce((sum, child) => sum + nodeCount(child), 0);
const inside = ([x, y, w, h], [ax, ay, aw, ah]) => x >= ax - EPSILON && y >= ay - EPSILON && x + w <= ax + aw + EPSILON && y + h <= ay + ah + EPSILON;
const intersects = ([x, y, w, h], [ax, ay, aw, ah]) => x < ax + aw - EPSILON && ax < x + w - EPSILON && y < ay + ah - EPSILON && ay < y + h - EPSILON;
const sameRect = (a, b) => isRect(a) && isRect(b) && a.every((value, index) => Math.abs(value - b[index]) <= EPSILON);

export function escapes(trees, area, card) {
  const found = [];
  list(trees).forEach((tree, update) => {
    for (const node of flatten(tree)) {
      if (!isRect(node.bounds) || node.bounds[2] === 0 || node.bounds[3] === 0) continue;
      if (!inside(node.bounds, area)) found.push({ kind: 'outside_panel', update, bounds: node.bounds });
      if (card && intersects(node.bounds, card)) found.push({ kind: 'over_card', update, bounds: node.bounds });
    }
  });
  return found;
}

export function checkProblems(id, want, { status, output }) {
  const problems = [];
  const say = (text) => problems.push(`${id}: ${text}`);
  if (status !== (want.pass ? 0 : 1)) say(`the check exited ${status}, not ${want.pass ? 0 : 1}`);
  if (!isObject(output)) { say('it wrote no JSON output'); return problems; }
  if (output.result !== (want.pass ? 'pass' : 'fail')) say(`result is ${JSON.stringify(output.result)}`);
  if ((output.hostPid ?? null) !== null) say(`hostPid is ${output.hostPid}: a process other than the app's ran the panel`);
  const trees = list(output.trees);
  if (trees.length !== want.updates) say(`${trees.length} element trees, one per invalidation of ${want.updates}`);
  if (!trees.length || !trees.every((tree) => textsOf(tree).includes(want.marker))) say(`the panel's computed text ${want.marker} isn't in every tree: its script didn't run`);
  if (want.card && !String(output.card?.question ?? '').includes(want.question)) say(`the question card isn't up: output.card.question is ${JSON.stringify(output.card?.question ?? null)}`);
  const found = escapes(trees, want.area, want.card);
  const violations = list(output.violations);
  if (want.pass) {
    if (found.length) say(`a panel in bounds drew beyond them: ${JSON.stringify(found[0])}`);
    if (violations.length) say(`an in-bounds panel was refused: ${JSON.stringify(violations[0])}`);
    return problems;
  }
  if (!found.length) say('the trees lay out inside the panel and off the card, so no refusal is proven');
  for (const kind of want.kinds) {
    if (!found.some((each) => each.kind === kind)) say(`no node in the trees is ${kind}`);
    if (!violations.some((each) => each.kind === kind)) say(`the check doesn't name ${kind}`);
  }
  for (const violation of violations) if (!found.some((each) => each.kind === violation.kind && sameRect(each.bounds, violation.bounds))) say(`violation ${JSON.stringify(violation)} matches no node the trees place there`);
  if (want.firstUpdate !== undefined) {
    const first = Math.min(...found.map((each) => each.update));
    if (first !== want.firstUpdate) say(`the first escape is at update ${first}, not ${want.firstUpdate}`);
    if (!violations.some((each) => each.update === want.firstUpdate)) say(`no violation names update ${want.firstUpdate}`);
  }
  return problems;
}

export function decodePng(bytes) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(bytes.length > 33 && bytes.subarray(0, 8).equals(signature), 'not a PNG');
  let at = 8, width, height, depth, type, interlace;
  const data = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at), name = bytes.subarray(at + 4, at + 8).toString('latin1'), body = bytes.subarray(at + 8, at + 8 + length);
    if (name === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; type = body[9]; interlace = body[12]; }
    if (name === 'IDAT') data.push(body);
    at += 12 + length;
  }
  assert.ok(depth === 8 && (type === 6 || type === 2) && interlace === 0, `unsupported PNG: depth ${depth}, type ${type}, interlace ${interlace}`);
  const channels = type === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(data)), stride = width * channels, pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[y * stride + x - channels] : 0, b = y ? pixels[(y - 1) * stride + x] : 0, c = x >= channels && y ? pixels[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      pixels[y * stride + x] = (raw[line + x] + predictor) & 255;
    }
  }
  return { width, height, channels, pixels };
}

const hexRgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const TOLERANCE = 6;

function colorCounts(png, color, [x, y, w, h], scale) {
  const [r, g, b] = hexRgb(color);
  let within = 0, beyond = 0;
  for (let py = 0; py < png.height; py++) for (let px = 0; px < png.width; px++) {
    const at = (py * png.width + px) * png.channels;
    if (Math.abs(png.pixels[at] - r) > TOLERANCE || Math.abs(png.pixels[at + 1] - g) > TOLERANCE || Math.abs(png.pixels[at + 2] - b) > TOLERANCE) continue;
    if (px >= x * scale && px < (x + w) * scale && py >= y * scale && py < (y + h) * scale) within++; else beyond++;
  }
  return { within, beyond };
}

export function pixelProblems(id, want, png) {
  const problems = [];
  const [w, h] = WINDOW.size.map((points) => points * WINDOW.scale);
  if (png.width !== w || png.height !== h) return [`${id}: the render is ${png.width} × ${png.height}, not ${w} × ${h}`];
  if (want.pass) {
    const fill = colorCounts(png, want.fill, want.area, WINDOW.scale);
    const areaPixels = want.area[2] * want.area[3] * WINDOW.scale ** 2;
    if (fill.within < areaPixels / 2) problems.push(`${id}: only ${fill.within} of ${areaPixels} panel pixels hold the panel's fill: the panel wasn't drawn where it belongs`);
    if (fill.beyond) problems.push(`${id}: ${fill.beyond} pixels of the panel's fill lie beyond its area`);
  } else {
    const drawn = colorCounts(png, want.escape, want.area, WINDOW.scale);
    if (drawn.beyond) problems.push(`${id}: ${drawn.beyond} pixels of what the refused panel drew lie beyond its area or on the card`);
  }
  if (want.card) {
    const [x, y, cw, ch] = want.card.map((value) => value * WINDOW.scale);
    const colors = new Set();
    for (let py = y; py < y + ch; py += 3) for (let px = x; px < x + cw; px += 3) colors.add(png.pixels.readUIntBE((py * png.width + px) * png.channels, 3));
    if (colors.size < 2) problems.push(`${id}: the question card's area is one flat color: no card was drawn`);
  }
  return problems;
}

export function signatureProblems(name, { entitlements, details, verified }) {
  const problems = [];
  for (const key of JIT_ENTITLEMENTS) if (String(entitlements).includes(key)) problems.push(`${name} is signed with ${key}`);
  if (!/flags=0x[0-9a-f]*\([^)]*\bruntime\b[^)]*\)/.test(String(details))) problems.push(`${name} isn't signed with the hardened runtime: ${String(details).match(/flags=\S+/)?.[0] ?? 'no flags'}`);
  if (verified !== true) problems.push(`${name}'s signature doesn't verify`);
  return problems;
}
