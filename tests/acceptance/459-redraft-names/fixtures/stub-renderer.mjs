import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const plan = JSON.parse(readFileSync(`${process.argv[1]}.plan.json`, 'utf8'));
const request = JSON.parse(readFileSync(process.argv.at(-1), 'utf8'));
const rendering = request.mode === 'render';

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
};
const COLOR_CONFIG_DIGEST = sha256('the stub color config');
const VIEW_TRANSFORM_DIGEST = sha256('our agx view transform');
const UNCALIBRATED_OFFSET_LX = 1000;
const FOUR_PI = 4 * Math.PI;

const segmentsOf = (pointer) => pointer.replace(/^\//, '').split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
function valueAt(document, pointer) {
  let at = document;
  for (const key of segmentsOf(pointer)) {
    if (at === null || typeof at !== 'object') return undefined;
    at = at[key];
  }
  return at;
}
function withValueAt(document, pointer, value) {
  const keys = segmentsOf(pointer);
  let at = document;
  for (const key of keys.slice(0, -1)) at = at[key] ??= {};
  at[keys.at(-1)] = value;
}
const itemsOf = (document) => (Array.isArray(document.items) ? document.items : Object.values(document.items ?? {}));
const itemById = (document, id) => itemsOf(document).find((item) => item?.id === id) ?? (Array.isArray(document.items) ? undefined : document.items?.[id]);

const fixture = plan.fixtures[request.fixture] ?? { document: null, probes: [] };
const document = JSON.parse(readFileSync(request.document, 'utf8'));
const probeDocuments = fixture.document
  ? fixture.probes.map((probe) => {
    const copy = structuredClone(fixture.document);
    for (const [pointer, value] of Object.entries(probe.set)) withValueAt(copy, pointer, value);
    return canonical(copy);
  })
  : [];
const seen = canonical(document);
const calibrated = new Set(fixture.document ? [canonical(fixture.document), ...probeDocuments] : []).has(seen);
const probe = fixture.probes[probeDocuments.indexOf(seen)] ?? fixture.probes
  .filter((p) => Object.entries(p.set).every(([pointer, value]) => canonical(valueAt(document, pointer)) === canonical(value)))
  .sort((a, b) => Object.keys(b.set).length - Object.keys(a.set).length)[0];

const coneSolidAngle = (outerDegrees) => 2 * Math.PI * (1 - Math.cos((outerDegrees * Math.PI) / 180));
const spotConvention = plan.spot === 'sphere_flux' ? 'sphere_flux' : 'cone_flux';
const spotFactor = (params) => (plan.spot === 'cone_flux' ? coneSolidAngle(params.outer) / FOUR_PI : 1);
function spotIntensity(params) {
  const handedFlux = params.power * spotFactor(params);
  return plan.spot === 'sphere_flux' ? handedFlux / FOUR_PI : handedFlux / coneSolidAngle(params.outer);
}
const falloff = (intensity, distance) => (plan.falloff === 'inverse_distance' ? intensity / distance : intensity / (distance * distance));
function quadrantViewFactor(x, y) {
  const a = Math.sqrt(1 + x * x), b = Math.sqrt(1 + y * y);
  return ((x / a) * Math.atan(y / a) + (y / b) * Math.atan(x / b)) / (2 * Math.PI);
}
const radianceSizeOf = (params) => (plan.area === 'radiance_kept' ? plan.radiance_from_size : params.size);
const rectRadiance = (params) => params.power / (Math.PI * radianceSizeOf(params)[0] * radianceSizeOf(params)[1]);
function illuminanceUnder(light, distance) {
  const params = light?.params ?? {};
  const kind = light?.kind ?? '';
  if (kind.startsWith('light.point')) return falloff(params.power / FOUR_PI, distance);
  if (kind.startsWith('light.spot')) return falloff(spotIntensity(params), distance);
  if (kind.startsWith('light.sun')) return params.illuminance;
  if (kind.startsWith('light.area')) {
    const [width, height] = params.size;
    return Math.PI * rectRadiance(params) * 4 * quadrantViewFactor(width / 2 / distance, height / 2 / distance);
  }
  return 0;
}
function lightStatement(item) {
  const params = item.params ?? {};
  const said = (ours, tool, factor, convention) => ({ item: item.id, ours, tool, factor, convention });
  if (item.kind.startsWith('light.point')) return said({ value: params.power, unit: 'lm' }, { value: params.power, unit: 'lm' }, 1, 'sphere_flux');
  if (item.kind.startsWith('light.spot')) return said({ value: params.power, unit: 'lm' }, { value: params.power * spotFactor(params), unit: 'lm' }, spotFactor(params), spotConvention);
  if (item.kind.startsWith('light.sun')) return said({ value: params.illuminance, unit: 'lx' }, { value: params.illuminance, unit: 'lx' }, 1, 'illuminance');
  if (plan.area === 'radiance_kept') return said({ value: params.power, unit: 'lm' }, { value: rectRadiance(params), unit: 'cd/m2' }, rectRadiance(params) / params.power, 'radiance_kept');
  return said({ value: params.power, unit: 'lm' }, { value: params.power, unit: 'lm' }, 1, 'power_kept');
}

const items = itemsOf(document).filter((item) => item && typeof item === 'object');
const translation = {
  items: Object.fromEntries(items.map((item) => [item.id, Object.fromEntries(Object.keys(item.params ?? {}).map((key) => [`params/${key}`, 'exact']))])),
  lights: items.filter((item) => String(item.kind).startsWith('light.')).map(lightStatement),
  view_transform: VIEW_TRANSFORM_DIGEST,
};

const [width, height] = request.settings?.resolution ?? [8, 8];
const ids = Object.values(request.ids ?? {}).sort((a, b) => a - b);
const inverted = plan.side === 'ours' && !calibrated;
const lit = (x) => (x % 2 === 0) !== inverted;
const probeReading = probe ? illuminanceUnder(itemById(document, probe.light), probe.distance) + (calibrated ? 0 : UNCALIBRATED_OFFSET_LX) : null;
const PASSES = {
  scene_linear: [3, (x) => (lit(x) ? [100, 100, 100] : [0, 0, 0])],
  display: [3, (x) => (lit(x) ? [1, 1, 1] : [0, 0, 0])],
  base_color: [3, (x) => (lit(x) ? [0.8, 0.8, 0.8] : [0.2, 0.2, 0.2])],
  normal: [3, (x) => (lit(x) ? [0, 0, 1] : [0, 1, 0])],
  depth: [1, (x) => (lit(x) ? [1] : [2])],
  direct: [1, (x) => (probeReading !== null ? [probeReading] : lit(x) ? [10] : [0])],
  shadow: [1, (x) => (lit(x) ? [0] : [1])],
  object_id: [1, (_, y) => [ids.length ? ids[Math.floor((y * ids.length) / height)] : 0]],
};
function frameOf(channels, pixel) {
  const data = new Array(width * height * channels);
  let at = 0;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) for (const v of pixel(x, y)) data[at++] = v;
  return { width, height, channels, data };
}

mkdirSync(request.out, { recursive: true });
let frames = Object.fromEntries(Object.keys(PASSES).map((pass) => [pass, `${pass}.json`]));
if (rendering && plan.copy_ours) {
  const oursOut = resolve(request.out, '..', '..', 'ours', 'out');
  if (!existsSync(join(oursOut, 'result.json'))) process.exit(1);
  frames = JSON.parse(readFileSync(join(oursOut, 'result.json'), 'utf8')).renderers.offline.frames;
  for (const name of Object.values(frames)) copyFileSync(join(oursOut, name), join(request.out, name));
} else if (rendering) {
  for (const [pass, [channels, pixel]] of Object.entries(PASSES)) writeFileSync(join(request.out, frames[pass]), JSON.stringify(frameOf(channels, pixel)));
}
const samples = request.settings?.samples ?? null;
writeFileSync(join(request.out, 'result.json'), JSON.stringify({
  tool: plan.tool,
  runner: plan.runner,
  missing: null,
  environment: { startup_file: null, addons: [], color_config: COLOR_CONFIG_DIGEST },
  translation,
  stopped: null,
  renderers: {
    offline: {
      effective: { ...request.settings },
      time_limit: null,
      samples: rendering ? { requested: samples, completed: samples } : { requested: samples },
      view_transform: { name: 'agx', digest: VIEW_TRANSFORM_DIGEST },
      ...(rendering ? { frames } : {}),
    },
  },
}));
