import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [configPath, requestPath] = process.argv.slice(2);
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const request = JSON.parse(readFileSync(requestPath, 'utf8'));
const document = JSON.parse(readFileSync(request.document, 'utf8'));
const items = Array.isArray(document.items) ? document.items : Object.values(document.items ?? {});
const documentText = JSON.stringify(document);

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const AGX_DIGEST = sha256('stub agx view transform');
const COLOR_CONFIG_DIGEST = sha256('stub color management config');
const CELL_METRES = 0.25;
const radians = (degrees) => (degrees * Math.PI) / 180;

const CONVENTIONS = {
  sphere: 'power over the whole sphere',
  cone: 'power inside the cone',
  power: 'power kept as its size changes',
  radiance: 'radiance kept as its size changes',
  sun: 'illuminance at normal incidence',
};

function translatedLight(item) {
  const params = item.params ?? {};
  if (item.kind === 'light.point@1') return { ours: { value: params.power, unit: 'lm' }, tool: { value: params.power, unit: 'lm' }, factor: 1, convention: CONVENTIONS.sphere };
  if (item.kind === 'light.sun@1') return { ours: { value: params.illuminance, unit: 'lx' }, tool: { value: params.illuminance, unit: 'lx' }, factor: 1, convention: CONVENTIONS.sun };
  if (item.kind === 'light.spot@1') {
    if (config.spot !== 'cone') return { ours: { value: params.power, unit: 'lm' }, tool: { value: params.power, unit: 'lm' }, factor: 1, convention: CONVENTIONS.sphere };
    const factor = config.spot_translation === 'unconverted' ? 1 : (1 - Math.cos(radians(params.outer ?? 45))) / 2;
    return { ours: { value: params.power, unit: 'lm' }, tool: { value: params.power * factor, unit: 'lm' }, factor, convention: CONVENTIONS.cone };
  }
  if (item.kind === 'light.area@1') {
    const keepsRadiance = config.area === 'radiance';
    const [a, b] = keepsRadiance ? config.radiance_size : params.size ?? [1, 1];
    const factor = 1 / (Math.PI * a * b);
    return { ours: { value: params.power, unit: 'lm' }, tool: { value: params.power * factor, unit: 'cd/m2' }, factor, convention: keepsRadiance ? CONVENTIONS.radiance : CONVENTIONS.power };
  }
  const value = params.power ?? params.illuminance ?? params.intensity ?? 1;
  return { ours: { value, unit: 'lm' }, tool: { value, unit: 'lm' }, factor: 1, convention: CONVENTIONS.sphere };
}

const lights = items.filter((item) => String(item.kind ?? '').startsWith('light.')).map((item) => ({ item, light: translatedLight(item) }));
const translation = {
  items: Object.fromEntries(items.map((item) => [item.id, Object.fromEntries(Object.keys(item.params ?? {}).map((key) => [`params/${key}`, 'exact']))])),
  lights: lights.map(({ item, light }) => ({ item: item.id, ...light })),
  view_transform: AGX_DIGEST,
};

const cornerTerm = (x, y, h) => {
  const rx = Math.hypot(x, h);
  const ry = Math.hypot(y, h);
  return (x / rx) * Math.atan(y / rx) + (y / ry) * Math.atan(x / ry);
};
function rectIlluminance(radiance, [a, b], u, v, h) {
  const [x1, x2, y1, y2] = [-a / 2 - u, a / 2 - u, -b / 2 - v, b / 2 - v];
  return (radiance / 2) * (cornerTerm(x2, y2, h) - cornerTerm(x1, y2, h) - cornerTerm(x2, y1, h) + cornerTerm(x1, y1, h));
}

const floor = items.find((item) => item.id === 'probe-floor');
function illuminanceOnFloor(x, z) {
  const floorHeight = floor.at?.pos?.[1] ?? 0;
  let total = 0;
  for (const { item, light } of lights) {
    const [lx, ly, lz] = item.at?.pos ?? [0, 0, 0];
    const h = ly - floorHeight;
    if (!light || h <= 0) continue;
    const [u, v] = [x - lx, z - lz];
    const d = Math.hypot(u, h, v);
    const cosine = h / d;
    const falloff = config.falloff === 'inverse-distance' ? d : d * d;
    if (item.kind === 'light.sun@1') total += light.tool.value;
    if (item.kind === 'light.point@1') total += (light.tool.value / (4 * Math.PI)) * cosine / falloff;
    if (item.kind === 'light.spot@1' && Math.acos(Math.min(1, cosine)) <= radians(item.params.outer) + 1e-9) {
      const solidAngle = config.spot === 'cone' ? 2 * Math.PI * (1 - Math.cos(radians(item.params.outer))) : 4 * Math.PI;
      total += (light.tool.value / solidAngle) * cosine / falloff;
    }
    if (item.kind === 'light.area@1') total += rectIlluminance(light.tool.value, item.params.size, u, v, h);
  }
  return total;
}

function bitsOf(pass) {
  let state = Number.parseInt(sha256(`${documentText}\u0000${pass}`).slice(0, 8), 16) | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) >= 2 ** 31;
  };
}

const [width, height] = request.settings?.resolution ?? [9, 9];
const pixels = width * height;
function frameOf(pass, channels, valueAt) {
  const bit = bitsOf(pass);
  const data = new Array(pixels * channels);
  for (let i = 0; i < pixels; i++) {
    const values = valueAt(i, bit);
    for (let c = 0; c < channels; c++) data[i * channels + c] = values[c];
  }
  return { width, height, channels, data };
}
const floorPointOf = (i) => [((i % width) - (width - 1) / 2) * CELL_METRES, (Math.floor(i / width) - (height - 1) / 2) * CELL_METRES];
const idTable = Object.values(request.ids ?? {}).sort((a, b) => a - b);

function renderedFrames() {
  return {
    scene_linear: frameOf('scene_linear', 3, (_, bit) => [bit() ? 100 : 0, bit() ? 100 : 0, bit() ? 100 : 0]),
    display: frameOf('display', 3, (_, bit) => [bit() ? 1 : 0, bit() ? 1 : 0, bit() ? 1 : 0]),
    base_color: frameOf('base_color', 3, (_, bit) => [bit() ? 1 : 0, bit() ? 1 : 0, bit() ? 1 : 0]),
    normal: frameOf('normal', 3, (_, bit) => (bit() ? [0, 1, 0] : [0, 0, 1])),
    depth: frameOf('depth', 1, (_, bit) => [bit() ? 2 : 1]),
    direct: frameOf('direct', 1, (i, bit) => [floor ? illuminanceOnFloor(...floorPointOf(i)) : bit() ? 100 : 0]),
    shadow: frameOf('shadow', 1, (_, bit) => [bit() ? 1 : 0]),
    object_id: frameOf('object_id', 1, (i) => [idTable.length ? idTable[i % idTable.length] : 0]),
  };
}

function writtenFrames() {
  if (config.copies_ours) {
    const theirs = join(request.out, '..', '..', 'ours', 'out');
    const copied = JSON.parse(readFileSync(join(theirs, 'result.json'), 'utf8')).renderers.offline.frames;
    for (const file of Object.values(copied)) copyFileSync(join(theirs, file), join(request.out, file));
    return copied;
  }
  return Object.fromEntries(Object.entries(renderedFrames()).map(([pass, frame]) => {
    writeFileSync(join(request.out, `${pass}.json`), JSON.stringify(frame));
    return [pass, `${pass}.json`];
  }));
}

const rendering = request.mode === 'render';
const samples = request.settings?.samples ?? 1;
const frames = rendering ? writtenFrames() : null;
const offline = {
  effective: { ...request.settings },
  time_limit: null,
  samples: rendering ? { requested: samples, completed: samples } : { requested: samples },
  view_transform: { name: 'agx', digest: AGX_DIGEST },
  ...(rendering ? { frames } : {}),
};
writeFileSync(join(request.out, 'result.json'), JSON.stringify({
  tool: { name: config.tool, version: config.version },
  runner: { version: config.runner_version },
  missing: null,
  environment: { startup_file: null, addons: [], color_config: COLOR_CONFIG_DIGEST },
  translation,
  stopped: null,
  renderers: { offline },
}));
