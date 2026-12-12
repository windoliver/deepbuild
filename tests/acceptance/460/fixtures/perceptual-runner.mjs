import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const planFile = process.argv[1].replace(/\.mjs$/, '.plan.json');
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
const request = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const sha = (text) => createHash('sha256').update(text).digest('hex');
const round = (v) => Math.round(v * 10000) / 10000;
const CHANNELS = { scene_linear: 3, base_color: 3, normal: 3, depth: 1, direct: 1, shadow: 1, object_id: 1 };

function inside(box, x, y) {
  return x >= box[0] && x < box[2] && y >= box[1] && y < box[3];
}

function writeFrames(picture, doc) {
  const [width, height] = request.settings.resolution;
  const subject = picture.subject ?? null;
  const subjectPaint = subject ? doc.items[doc.items[subject.item]?.material]?.params?.base_color : null;
  const background = picture.background ?? { from: [0.05, 0.05, 0.05], to: [0.35, 0.35, 0.35] };
  const data = Object.fromEntries(Object.keys(CHANNELS).map((pass) => [pass, []]));
  const add = (pass) => picture.passes?.[pass] ?? 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const onSubject = subject !== null && inside(subject.box, x, y);
      let color;
      if (onSubject) color = subject.colors[(Math.floor((x - subject.box[0]) / subject.cell) + Math.floor((y - subject.box[1]) / subject.cell)) % 2];
      else color = background.from.map((c, k) => c + ((background.to[k] - c) * x) / Math.max(1, width - 1));
      for (const patch of picture.patches ?? []) if (inside(patch.box, x, y)) color = patch.color;
      if (picture.black) color = [0, 0, 0];
      data.scene_linear.push(...color.map(round));
      const albedo = onSubject ? (subjectPaint ?? [0.8, 0.8, 0.8, 1]).slice(0, 3) : [0.5, 0.5, 0.5];
      data.base_color.push(...albedo.map((c) => round(c + add('base_color'))));
      data.normal.push(...[0, 0, 1].map((c) => round(c + add('normal'))));
      data.depth.push(round((onSubject ? 2 : 4) + add('depth')));
      data.direct.push(round(10 + add('direct')));
      data.shadow.push(round(add('shadow')));
      const id = onSubject ? request.ids[subject.item] : background.item ? request.ids[background.item] : 0;
      data.object_id.push(id ?? 0);
    }
  }
  const frames = {};
  for (const [pass, channels] of Object.entries(CHANNELS)) {
    writeFileSync(join(request.out, `${pass}.json`), JSON.stringify({ width, height, channels, data: data[pass] }));
    frames[pass] = `${pass}.json`;
  }
  return frames;
}

function answer(drawn) {
  appendFileSync(`${planFile}.log`, `${JSON.stringify({ fixture: request.fixture, variant: request.variant, mode: request.mode, settings: request.settings })}\n`);
  const picture = { ...drawn, ...(drawn.variants?.[request.variant] ?? {}) };
  const doc = JSON.parse(readFileSync(request.document, 'utf8'));
  const entries = Object.entries(doc.items ?? {});
  const agx = sha('our agx');
  const translation = {
    items: Object.fromEntries(entries.map(([id, item]) => [id, Object.fromEntries(Object.keys(item.params ?? {}).map((key) => [`params/${key}`, 'exact']))])),
    lights: entries.filter(([, item]) => String(item.kind).startsWith('light.')).map(([id, item]) => {
      const value = item.params?.power ?? item.params?.illuminance ?? 0;
      return { item: id, ours: { value, unit: 'lm' }, tool: { value, unit: 'lm' }, factor: 1, convention: 'power over the whole sphere' };
    }),
    view_transform: agx,
  };
  const rendering = request.mode === 'render';
  const samples = request.settings.samples ?? 1;
  const offline = {
    effective: { ...request.settings },
    time_limit: null,
    samples: rendering ? { requested: samples, completed: samples } : { requested: samples },
    view_transform: { name: 'agx', digest: agx },
    ...(rendering ? { frames: writeFrames(picture, doc) } : {}),
  };
  const result = {
    tool: plan.tool,
    runner: plan.runner,
    missing: null,
    environment: { startup_file: null, addons: [], color_config: sha('stub color config') },
    translation,
    stopped: null,
    renderers: { offline },
  };
  writeFileSync(join(request.out, 'result.json'), JSON.stringify(result));
}

const drawn = plan.pictures?.[request.fixture];
if (drawn) answer(drawn);
else await import(pathToFileURL(plan.delegate).href);
