import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const planFile = process.argv[1].replace(/\.mjs$/, '.plan.json');
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
const request = JSON.parse(readFileSync(process.argv[2], 'utf8'));
appendFileSync(`${planFile}.log`, `${JSON.stringify({ fixture: request.fixture, variant: request.variant, mode: request.mode })}\n`);

const take = { ...plan.default, ...(plan.fixtures?.[request.fixture] ?? {}) };
const sha = (text) => createHash('sha256').update(text).digest('hex');
const doc = JSON.parse(readFileSync(request.document, 'utf8'));
const items = Object.values(doc.items);
const rendering = request.mode === 'render';
const listed = (list, item, field) => (list ?? []).find((entry) => entry.item === item && entry.field === field);

const translated = {};
let stopped = null;
for (const item of items) {
  const fields = {};
  for (const key of Object.keys(item.params ?? {})) {
    const field = `params/${key}`;
    if (listed(take.drop, item.id, field)) continue;
    const inexact = listed(take.inexact, item.id, field);
    if (inexact && request.strict !== false && !listed(request.allow, item.id, field)) stopped ??= { item: item.id, field };
    fields[field] = inexact ? { used: inexact.used, touches: inexact.touches } : 'exact';
  }
  translated[item.id] = fields;
}

const LIGHTS = {
  'light.point@1': ['power', 'lm', 'power over the whole sphere'],
  'light.spot@1': ['power', 'lm', 'power over the whole sphere'],
  'light.sun@1': ['illuminance', 'lx', 'illuminance kept'],
  'light.area@1': ['power', 'lm', 'power kept as the size changes'],
};
const lights = items.filter((item) => LIGHTS[item.kind]).map((item) => {
  const [key, unit, convention] = LIGHTS[item.kind];
  return { item: item.id, ours: { value: item.params[key], unit }, tool: { value: item.params[key], unit }, factor: 1, convention };
});

function illuminanceUnder(item) {
  const p = item.params;
  const h = item.at?.pos?.[1] ?? 0;
  if (item.kind === 'light.sun@1') return p.illuminance;
  if (h <= 0) return 0;
  if (item.kind === 'light.point@1' || item.kind === 'light.spot@1') return p.power / (4 * Math.PI * h * h);
  if (item.kind === 'light.area@1') {
    const [a, b] = p.size;
    const x = a / 2 / h, y = b / 2 / h;
    const corner = (x / Math.hypot(1, x)) * Math.atan(y / Math.hypot(1, x)) + (y / Math.hypot(1, y)) * Math.atan(x / Math.hypot(1, y));
    return (4 * p.power * (corner / (2 * Math.PI))) / (a * b);
  }
  return 0;
}
const direct = items.reduce((sum, item) => sum + (LIGHTS[item.kind] ? illuminanceUnder(item) : 0), 0);

const [width, height] = request.settings.resolution;
const marks = items.filter((item) => item.kind.startsWith('mark.'));
const markAt = (x) => marks[Math.floor((x * marks.length) / width)];
const colorOf = (item) => doc.items[item?.material]?.params?.base_color ?? item?.params?.color ?? [0.5, 0.5, 0.5];
const offset = (adds, pass, item) => {
  const add = adds?.[pass];
  return typeof add === 'number' ? add : add?.[item?.id] ?? 0;
};
const CHANNELS = { scene_linear: 3, display: 3, base_color: 3, normal: 3, depth: 1, direct: 1, shadow: 1, object_id: 1 };
function pixel(pass, item, adds) {
  const shift = adds.reduce((sum, each) => sum + offset(each, pass, item), 0);
  if (pass === 'object_id') return [request.ids[item?.id] ?? 0];
  if (pass === 'normal') return [0, 1, 0];
  if (pass === 'depth') return [1 + shift];
  if (pass === 'direct') return [direct + shift];
  if (pass === 'shadow') return [shift];
  const scale = take.scale?.[pass] ?? 1;
  return colorOf(item).slice(0, 3).map((c) => c * scale + shift);
}
function writeFrames(prefix, adds) {
  const frames = {};
  for (const [pass, channels] of Object.entries(CHANNELS)) {
    const data = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.push(...pixel(pass, markAt(x), adds));
    const name = `${prefix}${pass}.json`;
    writeFileSync(join(request.out, name), JSON.stringify({ width, height, channels, data }));
    if (take.stale) utimesSync(join(request.out, name), new Date('2000-01-01T00:00:00Z'), new Date('2000-01-01T00:00:00Z'));
    frames[pass] = name;
  }
  return frames;
}

const frameless = !rendering || stopped || take.missing;
function renderer(effective, prefix, adds) {
  return {
    effective,
    time_limit: take.time_limit ?? null,
    samples: frameless ? { requested: request.settings.samples } : { requested: request.settings.samples, completed: take.completed ?? request.settings.samples },
    view_transform: take.view_transform ?? { name: 'agx', digest: sha('stub agx') },
    ...(frameless ? {} : { frames: writeFrames(prefix, adds) }),
  };
}
const offline = { ...request.settings, ...take.effective };
const renderers = { offline: renderer(offline, '', [take.add]) };
if (take.realtime !== null) renderers.realtime = renderer({ ...offline, ...take.realtime?.effective }, 'realtime-', [take.add, take.realtime?.add]);

const result = {
  tool: plan.tool,
  runner: plan.runner,
  missing: take.missing ?? null,
  environment: {
    startup_file: take.startup_file ?? null,
    addons: take.addons ?? [],
    color_config: (rendering && take.render_color_config) || (take.color_config ?? sha('stub color config')),
  },
  translation: { items: translated, lights, view_transform: (take.view_transform ?? { digest: sha('stub agx') }).digest },
  stopped,
  renderers,
};
writeFileSync(join(request.out, 'result.json'), JSON.stringify(result));
if (rendering && take.traceback) process.stderr.write('Traceback (most recent call last):\n  File "stub", line 1, in <module>\nRuntimeError: the stub planted a script error\n');
process.exitCode = take.exit ?? 0;
