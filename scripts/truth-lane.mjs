import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { directionalAlbedo } from '../parity/truth/albedo.mjs';
import { slabShares } from '../parity/truth/slab.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const LOOK = JSON.parse(readFileSync(join(root, 'parity', 'truth', 'look.json'), 'utf8'));
const DELTA_E = 2;
const FRACTION_FLOOR = 0.95;
const SSIM_FLOOR = 0.96;
const LINEAR_WITHIN = 0.01;
const ALBEDO_WITHIN = 0.01;
const CHANGED_FLOOR = 0.01;
const MATCH_SAMPLES = 64;
const BOUNCES = 255;
const ROUGHNESSES = [0.05, 0.3, 1];
const VIEWS = [0, 45, 80];
const THICKNESSES = [0.002, 0.006, 0.01];
const BEAM = { size: [125, 125], samples: 64 };
const SHARE_ERRORS = 4;
const SHARES_WITHIN = 0.005;
const CHANNELS = ['red', 'green', 'blue'];
const LOBES = {
  coat: { of: 'the coat over its base', roughness: '/coat_roughness', weight: '/coat' },
  sheen: { of: 'the sheen over its base', roughness: '/sheen/roughness', weight: '/sheen/weight' },
  iridescence: { of: 'the iridescence over its base', roughness: '/roughness', weight: '/iridescence/weight' },
  anodized: { of: 'the anodized metal', roughness: '/roughness', weight: '/iridescence/weight' },
  plastic: { of: 'the plastic', roughness: '/roughness', weight: '/specular_level' },
  metal: { of: 'the metal', roughness: '/roughness', weight: '/metallic' },
  flakes: { of: 'the flakes over their base', roughness: '/coat_roughness', weight: '/flakes/weight' },
  retroreflection: { of: 'the retroreflection', roughness: '/roughness', weight: '/retroreflection' },
};
const PLANTED_LANE = {
  tone_maps_differ: { traced: { tone_map: 'agx' } },
  reference_denoised: { path: { denoise: 'oidn' } },
  reference_stopped: { path: { stop: { noise: 0.01, min: 64, every: 64 } } },
  shadow_edge_hardened: { raster: { '/light_policy/soft/max_penumbra': 1 } },
  lit_pixels_off: { edit: 'lit_pixels_off' },
  lobe_dropped: { drop: true },
};

const requests = readFileSync(0, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
const { suite: suitePath, store = join(homedir(), '.deepbuild', 'parity-suite'), planted = null } = requests[0] ?? {};
const suite = suitePath ? JSON.parse(readFileSync(suitePath, 'utf8')) : { fixtures: [], lanes: {} };
const lane = suite.lanes?.truth ?? {};
const fixtures = new Map(suite.fixtures.map((f) => [f.name, f]));
const kept = resolve(store, 'truth');
const drawn = join(kept, 'drawn');
let references = null;

class Refused extends Error {
  constructor(verdict, reason) {
    super(reason);
    this.verdict = verdict;
  }
}
const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);
const sha256 = (value) => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const built = (name) => resolve(root, process.env.CARGO_TARGET_DIR ?? 'target', 'debug', name);
const percent = (share) => `${(share * 100).toFixed(2)}%`;
const apart = (a, b) => percent(Math.abs(a / b - 1));

function withSet(json, set) {
  const out = structuredClone(json);
  for (const [pointer, value] of Object.entries(set)) {
    const keys = pointer.slice(1).split('/');
    keys.slice(0, -1).reduce((at, key) => (at[key] ??= {}), out)[keys.at(-1)] = value;
  }
  return out;
}

const answered = new Map();
function ran(name, args, request) {
  const key = JSON.stringify([name, args, request]);
  if (answered.has(key)) return answered.get(key);
  if (!existsSync(built(name))) throw new Refused('BLOCKED', `${name} isn't built; build it with scripts/lease cargo build --locked --bin ${name}`);
  const run = spawnSync(built(name), args, { cwd: root, input: `${JSON.stringify(request)}\n`, encoding: 'utf8', maxBuffer: 2 ** 28, stdio: ['pipe', 'pipe', 'inherit'] });
  let answer = null;
  try { answer = JSON.parse((run.stdout ?? '').trim().split('\n').at(-1)); } catch { answer = null; }
  if (!answer || answer.error) throw new Refused('BLOCKED', `${name} ${args[0]}: ${answer?.error ?? `no answer, exit ${run.status}`}`);
  answered.set(key, answer);
  return answer;
}

const BY_CODE = { biased_reference: 'INVALID', failed: 'FAIL' };
function gpu(calls, plant = null) {
  mkdirSync(drawn, { recursive: true });
  const args = ['run', ...(plant ? ['--planted', plant] : []), ...(lane.adapters ? ['--adapters', lane.adapters] : [])];
  const { replies = [] } = ran('deep-gpu', args, { out: drawn, calls });
  const refused = replies.find((r) => r.code);
  if (refused) throw new Refused(BY_CODE[refused.code] ?? 'BLOCKED', refused.reason ?? JSON.stringify(refused.issues ?? refused));
  if (replies.length !== calls.length) throw new Refused('BLOCKED', `deep-gpu answered ${replies.length} of ${calls.length} calls`);
  return replies;
}

function view(doc, look, size, more = {}) {
  mkdirSync(join(kept, 'documents'), { recursive: true });
  const path = join(kept, 'documents', `${sha256(doc)}.json`);
  if (!existsSync(path)) writeFileSync(path, JSON.stringify(doc));
  return { call: 'view3d', doc: path, look, size, class: 'export', fps: 60, from: 0, frames: 1, capture: [0], targets: ['final', 'linear', 'ids'], ...more };
}
function referencesOfThisBuild() {
  references ??= join(kept, 'references', createHash('sha256').update(readFileSync(built('deep-gpu'))).digest('hex'));
  return { store: references };
}
const traced = (doc, look, size, path, more = referencesOfThisBuild()) => view(doc, look, size, { receipt: true, export: { frames: 'path_traced', path: { unbiased: true, bounces: BOUNCES, ...path } }, ...more });
const files = ({ frames: [shot] }) => ({ frame: join(drawn, `${shot.final}.png`), linear: join(drawn, `${shot.linear}.f32`), ids: join(drawn, `${shot.ids}.png`), picks: shot.picks });

function reference(fixture, doc, look, path, others) {
  const size = [fixture.size, fixture.size];
  const asked = [doc, { ...doc, seed: doc.seed + 1 }, ...others].map((d) => traced(d, look, size, { samples: fixture.samples, ...path }));
  const [here, ...finals] = gpu([{ call: 'adapter' }, ...asked]);
  const { samples, bounces, denoise, stop, roulette, regularized } = finals[0].receipt.final;
  const elsewhere = finals.flatMap(({ receipt }) => receipt.final.adapters).find(({ name }) => name !== here.adapter.name);
  if (elsewhere) throw new Refused('INCONCLUSIVE', `the kept reference was traced on ${elsewhere.name} and this run draws on ${here.adapter.name}; a comparison holds on one machine`);
  const [first, second, ...rest] = finals.map(files);
  const max = fixture['render.noise'].flat_variance_max;
  const [{ items }] = gpu([{ call: 'seed_noise', draws: [first, second], ids: first.ids, picks: first.picks, flat_variance_max: max }]);
  if (!items.length) throw new Refused('BLOCKED', 'render.noise: the reference shows no flat pixel to read');
  const worst = items.reduce((a, b) => (b.variance > a.variance ? b : a));
  const truth = { reference: { samples, bounces, denoise, stop, roulette, regularized }, noise: { variance: worst.variance, max } };
  if (worst.variance > max) throw Object.assign(new Refused('INVALID', `render.noise: at ${samples} samples two seeds of ${worst.item} vary by ${worst.variance.toExponential(2)}, past the fixture's ${max.toExponential(2)}, so the reference hasn't converged`), { truth });
  return { truth, first, again: second, rest, here: here.adapter };
}

function albedoCases(fixture, params) {
  const { roughness } = LOBES[fixture.lobe];
  return ROUGHNESSES.flatMap((r) => VIEWS.map((degrees) => ({ roughness: r, view: degrees, params: withSet(params, { [roughness]: r }) })));
}

function albedoMisses(lobe, cases) {
  return cases.flatMap(({ roughness, view: degrees, expected, ...sides }) => ['shipped', 'traced'].flatMap((side) => sides[side].flatMap((value, k) => {
    const what = `${LOBES[lobe].of} at roughness ${roughness} and ${degrees}°, ${CHANNELS[k]}, ${side === 'shipped' ? 'in raster' : 'traced'}: albedo ${value === null ? "isn't a number" : value.toFixed(4)}`;
    if (value === null) return [what];
    if (value > 1) return [`${what} passes 1`];
    return Math.abs(value / expected[k] - 1) > ALBEDO_WITHIN ? [`${what} is ${apart(value, expected[k])} off the f64 reference's ${expected[k].toFixed(4)}`] : [];
  })));
}

function regionMisses({ not_finite: broken, regions, frame, ablation }, lobe) {
  const misses = Object.entries(broken).filter(([, { pixels }]) => pixels).map(([side, { pixels, first: [x, y] }]) => `${pixels} pixels ${{ raster: 'in raster', traced: 'of the reference' }[side] ?? side} hold light that isn't a number, the first at ${x}, ${y}`);
  if (misses.length) return { verdict: 'FAIL', misses };
  const name = lobe ? 'sphere' : 'lit';
  const { fraction, delta_e: mean, linear } = regions[name];
  if (fraction < FRACTION_FLOOR) misses.push(`${lobe ? `${lobe} sphere` : 'lit'}: a fraction of ${percent(fraction)} of its pixels is under ΔE2000 ${DELTA_E}, under the floor of ${percent(FRACTION_FLOOR)}, where their mean is ${mean.toFixed(2)}`);
  const band = regions.shadow_band;
  if (band && !(band.ssim > SSIM_FLOOR)) misses.push(`shadow_band: SSIM ${band.ssim.toFixed(4)} isn't above ${SSIM_FLOOR}, where the whole frame reads ${frame.ssim.toFixed(4)}`);
  for (const [k, channel] of (linear ? CHANNELS : []).entries()) {
    const [ours, theirs] = [linear.raster[k], linear.traced[k]];
    if (!(Math.abs(ours - theirs) <= LINEAR_WITHIN * theirs)) misses.push(`${lobe} sphere: its ${channel} linear mean in raster is ${ours.toFixed(4)}, ${apart(ours, theirs)} off the traced ${theirs.toFixed(4)}`);
  }
  if (misses.length) return { verdict: 'FAIL', misses };
  const inert = ablation && Math.min(ablation.raster, ablation.traced) < CHANGED_FLOOR;
  return inert ? { verdict: 'INVALID', misses: [`${lobe}: with it at 0 the frame changes on ${percent(ablation.raster)} of the sphere in raster and ${percent(ablation.traced)} traced, so the row shows no ${lobe}`] } : { verdict: 'PASS', misses };
}

function compared(fixture, doc, plant, change) {
  const size = [fixture.size, fixture.size];
  const looks = { raster: LOOK, traced: { ...LOOK, ...change.traced } };
  if (looks.raster.tone_map !== looks.traced.tone_map) throw new Refused('INVALID', `tone_map: raster goes through ${looks.raster.tone_map} and the traced reference through ${looks.traced.tone_map}, and the lane compares through one`);
  const { lobe } = fixture;
  const [sphere, { material } = {}] = lobe ? Object.entries(doc.items).find(([, item]) => item.kind === 'ball@1') : [];
  const other = withSet(doc, lobe ? { [`/items/${material}/params${LOBES[lobe].weight}`]: 0 } : { '/items/sun/params/illuminance': 0 });
  const { truth, first, again, rest: [second], here } = reference(fixture, doc, looks.traced, change.path, [other]);

  const cases = lobe ? albedoCases(fixture, doc.items[material].params) : [];
  const raster = [change.drop ? other : withSet(doc, change.raster ?? {}), ...(lobe ? [other] : [])];
  const inShader = change === NOTHING ? plant : null;
  const replies = gpu([
    traced(doc, looks.traced, size, { samples: MATCH_SAMPLES }),
    ...raster.map((d) => view(d, looks.raster, size)),
    ...cases.map(({ params, view: degrees }) => ({ call: 'material_albedo', params, view: degrees })),
  ], inShader);
  truth.match = replies[0].receipt.final.match.map(({ item, iou, ev }) => ({ item, iou, ev }));
  const [ours, without] = replies.slice(1, 1 + raster.length).map(files);
  const albedos = replies.slice(1 + raster.length);
  const read = cases.map(({ roughness, view: degrees, params }, k) => ({ roughness, view: degrees, shipped: albedos[k].raster, traced: albedos[k].traced, expected: directionalAlbedo(params, degrees) }));
  if (lobe) truth.albedo = read;

  const pick = lobe ? Number(Object.entries(first.picks).find(([, id]) => id.split('#')[0] === sphere)[0]) : null;
  const also = {
    "of the reference's second seed": again.linear,
    [`of the reference without its ${lobe ?? 'sun'}`]: second.linear,
    ...(lobe ? { [`in raster without its ${lobe}`]: without.linear } : {}),
  };
  const answer = ran('deep-oracle', ['truth'], {
    also,
    ids: first.ids, sphere: pick, raster: ours, traced: first, dark: lobe ? null : second.linear, edit: change.edit ?? null,
    ablation: lobe ? { raster: without.frame, traced: second.frame } : null, delta_e: DELTA_E, ssim: SSIM_FLOOR, pictures: join(kept, 'pictures'),
  });
  const named = (paths) => Object.fromEntries(Object.entries(paths).map(([k, path]) => [k, relative(store, path)]));
  Object.assign(truth, answer, { frames: named(answer.frames), masks: named(answer.masks), failing: relative(store, answer.failing) });
  const layered = albedoMisses(lobe, read);
  const region = regionMisses(answer, lobe);
  return { verdict: layered.length ? 'FAIL' : region.verdict, reason: [...layered, ...region.misses].join('; ') || null, truth, adapter: here };
}

function slab(fixture, doc, plant) {
  const thick = (metres) => withSet(doc, { '/items/slab/params/size/2': metres });
  const beams = THICKNESSES.map((metres) => traced(thick(metres), LOOK, BEAM.size, { samples: BEAM.samples, beam: true }, {}));
  const [here, still, ...walked] = gpu([{ call: 'adapter' }, view(doc, LOOK, [fixture.size, fixture.size]), ...beams], plant);
  const { radius } = Object.values(doc.items).find((item) => item.params?.subsurface).params.subsurface;
  const misses = [];
  const measured = THICKNESSES.flatMap((thickness, i) => {
    const { paths, reflected, transmitted } = walked[i].receipt.final.slab;
    const expected = slabShares({ thickness, radius, paths, seed: doc.seed });
    return CHANNELS.map((channel, k) => {
      const beam = { thickness, channel, paths };
      for (const [side, ours] of Object.entries({ reflected, transmitted })) {
        beam[side] = { share: ours.share[k], error: ours.error[k], expected: expected[side][k] };
        const errors = Math.abs(ours.share[k] - expected[side][k]) / Math.hypot(ours.error[k], expected[`${side}_error`][k]);
        if (ours.share[k] === null) misses.push(`${channel}: the ${side} share through ${thickness * 1000} mm isn't a number`);
        else if (!(errors <= SHARE_ERRORS)) misses.push(`${channel}: the ${side} share through ${thickness * 1000} mm is ${ours.share[k].toFixed(4)}, ${errors.toFixed(1)} standard errors off the f64 walk's ${expected[side][k].toFixed(4)}`);
      }
      const sum = beam.reflected.share + beam.transmitted.share;
      if (!(Math.abs(sum - 1) <= SHARES_WITHIN)) misses.push(`${channel}: the shares through ${thickness * 1000} mm sum to ${sum.toFixed(4)}`);
      return beam;
    });
  });
  const reading = { frame: relative(store, files(still).frame), of: 'raster\'s diffusion profile, another model, so never a verdict' };
  return { verdict: misses.length ? 'FAIL' : 'PASS', reason: misses.join('; ') || null, truth: { slab: measured, reading }, adapter: here.adapter };
}

const NOTHING = {};
function answer({ fixture: name, twin }) {
  const fixture = fixtures.get(name);
  const plant = twin?.planted ?? planted;
  try {
    const path = isAbsolute(fixture.document) ? fixture.document : join(root, fixture.document);
    const doc = withSet(JSON.parse(readFileSync(path, 'utf8')), { ...fixture.set, ...twin?.set });
    const { adapter, ...judged } = fixture.beam ? slab(fixture, doc, plant) : compared(fixture, doc, plant, PLANTED_LANE[plant] ?? NOTHING);
    return { ...judged, digest: sha256(judged.truth), backend: 'metal', adapter: { name: adapter.name, driver: adapter.driver } };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return { verdict: error.verdict, reason: error.message, ...(error.truth ? { truth: error.truth } : {}) };
  }
}

for (const request of requests) console.log(JSON.stringify(answer(request)));
