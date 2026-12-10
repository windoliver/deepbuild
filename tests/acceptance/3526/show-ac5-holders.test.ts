import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FLICKS, FOOTPRINT, ID, LICENSE, WRITER, docId, holderProblems, isObject, look, none, readingOf, requireMacos, runGpu, runShow, scene, scratch, sha256, short,
  showCall, showScenario, snapshotSha, useBins, writeJson, type JsonObject, type JsonValue,
} from './show-helpers.ts';

const bins = useBins();
const CHURN = 200;
const LAST = CHURN - 1;
const FILM_DOC = docId(52);
const FORM_DOC = docId(53);
const LAMP_SIZE: [number, number] = [96, 72];
const FILM_SIZE: [number, number] = [160, 90];
const FORM_SIZE: [number, number] = [64, 36];
const CUT = 2 * FLICKS;
const HOLDERS = { transitions: 'CACHE', forms: 'BAKED' } as const;
const FLOOR_BYTES = 6_000_000;
const LOOK = look('lamps-3526', { basis: 'physical', exposure: 7 });

const iesFile = (k: number): string => ['IESNA:LM-63-2002', `[TEST] lamp ${String(k).padStart(3, '0')} of issue 3526`, 'TILT=NONE', `1 ${1000 + 5 * k} 1 4 1 1 2 0 0 0`, '1 1 40', '0 15 30 180', '0', '1000 870 0 0', ''].join('\n');

function lampDoc(sha: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 4], target: [0, 0, 0], fov: 50 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    grey: { kind: 'material@1', params: { base_color: [0.5, 0.5, 0.5, 1], roughness: 1, specular_level: 0 } },
    floor: { kind: 'mark.box@1', params: { size: [6, 0.1, 6] }, at: { pos: [0, -0.05, 0] }, material: 'grey' },
    lamp: { kind: 'light.point@1', params: { power: 'from_file', color: [1, 1, 1], radius: 0.001, range: 1000, distribution: sha }, at: { pos: [0, 1, 0] } },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { withIds[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id: 'lamp-3526', profile: 'scene', title: 'A lamp shaped by its photometric table', description: 'A spot lamp over a floor, for the photometric tables of issue 3526.',
    size: LAMP_SIZE, camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } },
    layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, items: withIds,
  };
}

interface Lamps { peak: number; lastHash: string | null; problems: string[] }
function drawLamps(order: number[], what: string): Lamps {
  const out = scratch();
  const doc = (k: number): string => writeJson(out, `lamp-${k}`, lampDoc(sha256(iesFile(k))));
  const assets = new Map(order.map((k) => {
    const path = join(out, `lamp-${k}.ies`);
    writeFileSync(path, iesFile(k));
    return [k, path] as const;
  }));
  const calls = order.map((k) => {
    const sha = sha256(iesFile(k));
    return { call: 'view3d', look: LOOK, doc: doc(k), size: LAMP_SIZE, frames: 1, capture: [0], assets: { [sha]: assets.get(k)! }, licenses: { [sha]: LICENSE } };
  });
  const { replies, peakFootprint } = runGpu(bins('deep-gpu'), out, calls, what);
  const problems: string[] = [];
  const hashes = replies.map((r, i) => {
    const frames = Array.isArray(r['frames']) ? r['frames'].filter(isObject) : [];
    const hash = typeof frames[0]?.['pixel_hash'] === 'string' ? frames[0]['pixel_hash'] : null;
    if (r['code'] !== undefined || hash === null) problems.push(`${what}: photometric asset ${order[i]! + 1} isn't drawn: ${short(r)}`);
    return hash;
  });
  return { peak: peakFootprint, lastHash: hashes[hashes.length - 1] ?? null, problems };
}

const threshold = (k: number): number => Number((0.2 + 0.003 * k).toFixed(3));
function filmDoc(k: number): JsonObject {
  const rect = (id: string, box: number[], role: string, order: string): JsonObject => ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } });
  return {
    format: 1, profile: 'film', title: 'An operator transition on its reveal', description: 'An operator transition aligned on its reveal, for the holders of issue 3526.',
    size: FILM_SIZE, camera: 'cam', transport: { span: '4s' }, requires: { modules: { effects: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a0', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
      field_out: rect('field_out', [-200, -200, 720, 580], 'ink', 'c1'),
      field_in: rect('field_in', [800, -200, 720, 580], 'accent', 'c2'),
      step: {
        id: 'step', kind: 'gpu.pass@1', name: 'step', order: 'z0',
        params: {
          origin: 'composed', about: 'The incoming side once progress passes its threshold.',
          inputs: {
            outgoing: { type: 'texture', from: { transition: 'outgoing' } },
            incoming: { type: 'texture', from: { transition: 'incoming' } },
            progress: { type: 'f32', unit: 'ratio', from: { transition: 'progress' }, range: [0, 1], default: 0 },
          },
          steps: {
            uv: { op: 'screen_uv@1' },
            o: { op: 'sample@1', args: { tex: 'outgoing', uv: 'uv', lod: 0.0 } },
            i: { op: 'sample@1', args: { tex: 'incoming', uv: 'uv', lod: 0.0 } },
            show: { op: 'lt@1', args: { a: threshold(k), b: 'progress' } },
            out: { op: 'select@1', args: { f: 'o', t: 'i', cond: 'show' } },
            cov: { op: 'select@1', args: { f: 0.0, t: 1.0, cond: 'show' } },
          },
          outputs: { color: 'out', coverage: 'cov', blend: 'replace' }, cost: { ns_per_px: 0.05 }, resolution: 'full',
        },
      },
    },
    shots: {
      a: { start: '0s', end: '2s', camera: 'cam', move: 'hold', target: [160, 90, 0], view_width: 320 },
      b: { start: '2s', end: '4s', camera: 'cam', move: 'hold', target: [1160, 90, 0], view_width: 320 },
    },
    transitions: { x: { from: 'a', to: 'b', kind: 'operator', operator: { op: 'step', reads: ['outgoing', 'incoming', 'progress'] }, span: '1s', align: 'reveal', progress: 'linear' } },
  };
}

const height = (k: number): number => Number((0.6 + 0.005 * k).toFixed(3));
function formDoc(k: number): JsonObject {
  const y = height(k);
  return {
    ...scene('A ball dropped on a floor', FORM_SIZE, {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 10], target: [0, 1, 0], fov: 40 } },
      ball: { kind: 'mark.sphere@1', params: { size: [0.22, 0.22, 0.22] }, at: { pos: [0, y, 0] } },
    }, { seed: 1, transport: { span: '2s', frame_rate: [30, 1] } }),
    worlds: {
      w: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 1, mode: 'dynamic',
        capacity: { bodies: 64, shapes: 64, joints: 64, contacts: 256, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
        contact_materials: { clay: { friction: 0.9, restitution: 0, density: 1000 } },
        shapes: { ball: { kind: 'sphere', radius: 0.11 }, floor: { kind: 'box', half: [5, 0.1, 5] } },
        bodies: {
          floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'clay' }], pose: { pos: [0, -0.1, 0] } },
          ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'clay' }], pose: { pos: [0, y, 0] }, mass: 0.43, damping: { linear: 4 } },
        },
        outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
      },
    },
  };
}

const evalAtCut = (doc: string): JsonObject => ({ call: 'eval', doc, t: CUT, pixels: true, size: FILM_SIZE });
const pageExport = (doc: string, out: string): JsonObject => ({ call: 'export', doc, out, video: { codec: 'page' }, size: FORM_SIZE, frame_rate: [30, 1] });


function pageRest(reply: JsonObject, out: string, what: string): { text: string; problem: string | null } {
  if (reply['outcome'] !== 'exported') return { text: '', problem: `${what} isn't exported: ${short(reply)}` };
  const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as JsonValue;
  const states = isObject(manifest) && Array.isArray(manifest['states']) ? manifest['states'].filter(isObject) : [];
  if (states.length === 0) return { text: '', problem: `${what}: its page's manifest holds no state: ${short(manifest)}` };
  return { text: JSON.stringify(states.map((s) => ({ t: s['t'] ?? null, frame_hash: s['frame_hash'] ?? null }))), problem: null };
}

describe(`${ID.ac5} photometric tables, operator transitions and played forms stay within their bounds in one process`, () => {
  it(`${ID.ac5} after 200 different operator transitions and 200 different played forms through one deep-show process, CACHE and BAKED are each within their bounds, and the last of each reads the same as from a fresh process`, () => {
    requireMacos('deep-show');
    const evidence = scratch();
    const pages = Array.from({ length: CHURN }, (_, k) => join(evidence, `page-${k}`));
    const calls: JsonObject[] = [];
    for (let k = 0; k < CHURN; k++) {
      calls.push(showCall(FILM_DOC, filmDoc(k), FILM_SIZE), evalAtCut(FILM_DOC));
      calls.push(showCall(FORM_DOC, formDoc(k), FORM_SIZE), pageExport(FORM_DOC, pages[k]!));
    }
    calls.push(FOOTPRINT);
    const replies = runShow(bins('deep-show'), showScenario(evidence, [FILM_DOC, FORM_DOC], calls), `${CHURN} of each through one deep-show process`);

    const drawn: string[] = [];
    let lastFilm: string | null = null;
    let lastForm = '';
    for (let k = 0; k < CHURN; k++) {
      const at = (i: number): JsonObject => replies[4 * k + i]!;
      const [filmShown, filmReply, formShown, formReply] = [at(0), at(1), at(2), at(3)];
      const film = filmReply['outcome'] === 'evaluated' ? snapshotSha(filmReply) : null;
      const form = pageRest(formReply, pages[k]!, `played form ${k + 1} (ball at ${height(k)} m)`);
      if (filmShown['outcome'] !== 'presented') drawn.push(`operator transition ${k + 1} (threshold ${threshold(k)}) isn't presented: ${short(filmShown)}`);
      if (formShown['outcome'] !== 'presented') drawn.push(`played form ${k + 1} (ball at ${height(k)} m) isn't presented: ${short(formShown)}`);
      if (film === null) drawn.push(`operator transition ${k + 1} (threshold ${threshold(k)}): its eval at the cut draws no snapshot: ${short(filmReply)}`);
      if (form.problem) drawn.push(form.problem);
      [lastFilm, lastForm] = [film, form.text];
    }
    none(drawn.slice(0, 12), `each of the ${CHURN} operator transitions and played forms is presented and drawn in the one process`);

    const after = readingOf(replies[replies.length - 1], `after ${CHURN} of each`);
    console.log(`PROOF ${ID.ac5} after ${CHURN} of each: ${short(after.gauges.filter((g) => Object.values(HOLDERS).includes(g.name as never)), 2000)}`);
    none([
      ...holderProblems(after, HOLDERS.transitions, CHURN, 'operator transitions'),
      ...holderProblems(after, HOLDERS.forms, CHURN, 'played forms'),
    ], `each holder after ${CHURN} of its entries, read from its gauge, within its declared bounds`);

    const fresh = scratch();
    const freshPage = join(fresh, 'page');
    const again = runShow(bins('deep-show'), showScenario(fresh, [FILM_DOC, FORM_DOC], [
      showCall(FILM_DOC, filmDoc(LAST), FILM_SIZE), evalAtCut(FILM_DOC),
      showCall(FORM_DOC, formDoc(LAST), FORM_SIZE), pageExport(FORM_DOC, freshPage),
    ]), 'the last of each in a fresh deep-show process');
    const freshFilm = snapshotSha(again[1]!);
    const freshForm = pageRest(again[3]!, freshPage, 'the last played form in a fresh process');
    const differs: string[] = [];
    if (freshFilm !== lastFilm) differs.push(`operator transition ${CHURN} (threshold ${threshold(LAST)}): the long process's frame at the cut is ${lastFilm}, a fresh process's ${short(freshFilm ?? again[1])}`);
    if (freshForm.problem || freshForm.text !== lastForm) differs.push(`played form ${CHURN} (ball at ${height(LAST)} m): the long process's page rests at ${lastForm}, a fresh process's at ${freshForm.problem ?? freshForm.text}`);
    none(differs, 'the last of each reads the same in the long process as in a fresh one');
  }, 7_200_000);

  it(`${ID.ac5} after 200 different photometric assets through one deep-gpu process, the tables it holds don't grow past what 100 hold, and the last asset's frame is a fresh process's`, () => {
    requireMacos('the GPU layer');
    const all = Array.from({ length: CHURN }, (_, k) => k);
    const churned = drawLamps(all, `${CHURN} different photometric assets in one deep-gpu process`);
    const half = drawLamps(all.map((k) => Math.min(k, CHURN / 2 - 1)), `${CHURN / 2} different photometric assets, the last of them drawn again to ${CHURN} calls`);
    const one = drawLamps(all.map(() => LAST), `one photometric asset drawn ${CHURN} times`);
    none([...churned.problems, ...half.problems, ...one.problems].slice(0, 10), 'each lamp is drawn from its photometric asset');
    expect(churned.lastHash, `the lamp's photometric table shapes its frame: asset ${CHURN} draws another frame than asset ${CHURN / 2}`).not.toBe(half.lastHash);

    const first = half.peak - one.peak;
    const second = churned.peak - half.peak;
    const allowed = Math.max(first / 2, FLOOR_BYTES);
    console.log(`PROOF ${ID.ac5} peak memory footprint: ${CHURN} tables ${churned.peak} B, ${CHURN / 2} tables ${half.peak} B, one table ${one.peak} B; the first ${CHURN / 2} tables add ${first} B, the next ${CHURN / 2} add ${second} B`);
    expect(second, `Memo::ies: the second ${CHURN / 2} photometric tables add ${second} B to the process's peak memory footprint (${churned.peak} B against ${half.peak} B), past ${allowed} B, half the ${first} B the first ${CHURN / 2} add: it keeps every table it read`).toBeLessThanOrEqual(allowed);

    const fresh = drawLamps([LAST], `photometric asset ${CHURN} in a fresh deep-gpu process`);
    none(fresh.problems, 'the last lamp is drawn in a fresh process');
    expect(churned.lastHash, `photometric asset ${CHURN} (${sha256(iesFile(LAST))}): the long process's frame hashes ${churned.lastHash}, a fresh process's ${fresh.lastHash}`).toBe(fresh.lastHash);
  }, 7_200_000);
});
