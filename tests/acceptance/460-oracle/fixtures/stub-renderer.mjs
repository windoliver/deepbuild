import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const planFile = process.argv[1].replace(/\.mjs$/, '.plan.json');
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
const request = JSON.parse(readFileSync(process.argv[2], 'utf8'));
appendFileSync(`${planFile}.log`, `${JSON.stringify({ fixture: request.fixture, variant: request.variant, mode: request.mode })}\n`);

const look = { ...plan.default, ...(plan.fixtures?.[request.fixture] ?? {}) };
const doc = JSON.parse(readFileSync(request.document, 'utf8'));
const items = Object.values(doc.items);
const rendering = request.mode === 'render';

const LIGHTS = {
  'light.sun@1': ['illuminance', 'lx', 'illuminance kept'],
  'light.point@1': ['power', 'lm', 'power over the whole sphere'],
};
const translation = {
  items: Object.fromEntries(items.map((item) => [item.id, Object.fromEntries(Object.keys(item.params ?? {}).map((key) => [`params/${key}`, 'exact']))])),
  lights: items.filter((item) => LIGHTS[item.kind]).map((item) => {
    const [key, unit, convention] = LIGHTS[item.kind];
    return { item: item.id, ours: { value: item.params[key], unit }, tool: { value: item.params[key], unit }, factor: 1, convention };
  }),
  view_transform: 'stub agx',
};

const LIT = 2;
const [width, height] = request.settings.resolution;
const subject = doc.items.subject;
const ground = items.find((item) => item.kind === 'mark.box@1' && item.id !== 'subject');
const inSubject = (x, y) => subject !== undefined && x >= width / 4 && x < (3 * width) / 4 && y >= height / 4 && y < (3 * height) / 4;
const colorOf = (item) => (doc.items[item?.material]?.params?.base_color ?? [0.5, 0.5, 0.5]).slice(0, 3);
const illuminance = items.reduce((sum, item) => sum + (item.kind === 'light.sun@1' ? item.params.illuminance : 0), 0);
const shadow = look.drops_shadow ? 0 : look.shadow ?? 0;
const gain = look.gain ?? 1;
const subjectGain = look.subject_gain ?? 1;
const rounded = (v) => Math.round(v * 1e6) / 1e6;

function pixel(pass, x, y) {
  const own = inSubject(x, y);
  const item = own ? subject : ground;
  if (pass === 'scene_linear') return colorOf(item).map((c) => rounded(c * LIT * gain * (own ? subjectGain * (1 - shadow) : 1)));
  if (pass === 'base_color') return colorOf(item);
  if (pass === 'normal') return [0, 0, 1];
  if (pass === 'depth') return [own ? 2 : 4];
  if (pass === 'direct') return [illuminance * (own ? 1 - shadow : 1)];
  if (pass === 'shadow') return [own ? shadow : 0];
  return [request.ids[item?.id] ?? 0];
}

const CHANNELS = { scene_linear: 3, base_color: 3, normal: 3, depth: 1, direct: 1, shadow: 1, object_id: 1 };
function writeFrames() {
  const frames = {};
  for (const [pass, channels] of Object.entries(CHANNELS)) {
    const data = new Array(width * height * channels);
    let at = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (const v of pixel(pass, x, y)) data[at++] = v;
    writeFileSync(join(request.out, `${pass}.json`), JSON.stringify({ width, height, channels, data }));
    frames[pass] = `${pass}.json`;
  }
  return frames;
}

const evaluated = rendering && typeof look.evaluated === 'string';
if (evaluated) writeFileSync(join(request.out, 'evaluated.json'), look.evaluated);
const result = {
  tool: plan.tool,
  runner: plan.runner,
  missing: null,
  environment: { startup_file: null, addons: [], color_config: 'stub color config' },
  translation,
  stopped: null,
  renderers: {
    offline: {
      effective: request.settings,
      time_limit: null,
      samples: { requested: request.settings.samples, completed: request.settings.samples },
      view_transform: { name: 'agx', digest: 'stub agx' },
      ...(rendering ? { frames: writeFrames() } : {}),
    },
  },
  ...(evaluated ? { evaluated: 'evaluated.json' } : {}),
};
writeFileSync(join(request.out, 'result.json'), JSON.stringify(result));
