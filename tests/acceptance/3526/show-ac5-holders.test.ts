import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  FLICKS, FOOTPRINT, ID, docId, holderProblems, isObject, none, readingOf, renderBack, requireMacos, runShow, scene, scratch, short, showCall,
  showScenario, snapshotSha, store, useBins, type JsonObject, type JsonValue,
} from './show-helpers.ts';

const bins = useBins();
const CHURN = 200;
const LAST = CHURN - 1;
const LAMP_DOC = docId(51);
const FILM_DOC = docId(52);
const FORM_DOC = docId(53);
const LAMP_SIZE: [number, number] = [96, 72];
const FILM_SIZE: [number, number] = [160, 90];
const FORM_SIZE: [number, number] = [64, 36];
const CUT = 2 * FLICKS;
const HOLDERS = { ies: 'Memo::ies', transitions: 'CACHE', forms: 'BAKED' } as const;

const iesFile = (k: number): string => ['IESNA:LM-63-2002', `[TEST] lamp ${k} of issue 3526`, 'TILT=NONE', `1 ${1000 + 5 * k} 1 4 1 1 2 0 0 0`, '1 1 40', '0 15 30 180', '0', '1000 870 0 0', ''].join('\n');

const lampDoc = (sha: string): JsonObject => scene('A lamp shaped by its photometric table', LAMP_SIZE, {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [2.5, 2, 5], target: [0, 0, 0], fov: 40 } },
  floor: { kind: 'extrude@1', params: { outline: [[-2, -2], [2, -2], [2, 2], [-2, 2]], depth: 0.1 } },
  lamp: { kind: 'light.spot@1', params: { power: 'from_file', color: [1, 1, 1], distribution: sha }, at: { pos: [0, 0, 2.5] } },
});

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

interface Read { lamp: string | null; film: string | null; form: string }

describe(`${ID.ac5} photometric tables, operator transitions and played forms stay within their bounds in one process`, () => {
  it(`${ID.ac5} after 200 different photometric assets, 200 different operator transitions and 200 different played forms through one deep-show process, Memo::ies, CACHE and BAKED are each within their bounds, and the last of each reads the same as from a fresh process`, () => {
    requireMacos('3D render-back');
    const evidence = scratch();
    const shas = Array.from({ length: CHURN }, (_, k) => store(evidence, iesFile(k)));
    const pages = Array.from({ length: CHURN }, (_, k) => join(evidence, `page-${k}`));
    const calls: JsonObject[] = [];
    for (let k = 0; k < CHURN; k++) {
      calls.push(showCall(LAMP_DOC, lampDoc(shas[k]!), LAMP_SIZE), renderBack(LAMP_DOC, k + 1, LAMP_SIZE));
      calls.push(showCall(FILM_DOC, filmDoc(k), FILM_SIZE), evalAtCut(FILM_DOC));
      calls.push(showCall(FORM_DOC, formDoc(k), FORM_SIZE), pageExport(FORM_DOC, pages[k]!));
    }
    calls.push(FOOTPRINT);
    const replies = runShow(bins('deep-show'), showScenario(evidence, [LAMP_DOC, FILM_DOC, FORM_DOC], calls), `${CHURN} of each through one deep-show process`);

    const drawn: string[] = [];
    let long: Read = { lamp: null, film: null, form: '' };
    for (let k = 0; k < CHURN; k++) {
      const lamp = snapshotSha(replies[6 * k + 1]!);
      const filmReply = replies[6 * k + 3]!;
      const film = filmReply['outcome'] === 'evaluated' ? snapshotSha(filmReply) : null;
      const form = pageRest(replies[6 * k + 5]!, pages[k]!, `played form ${k + 1} (ball at ${height(k)} m)`);
      if (lamp === null) drawn.push(`photometric asset ${k + 1} (${shas[k]}): its render_back draws no snapshot: ${short(replies[6 * k + 1])}`);
      if (film === null) drawn.push(`operator transition ${k + 1} (threshold ${threshold(k)}): its eval at the cut draws no snapshot: ${short(filmReply)}`);
      if (form.problem) drawn.push(form.problem);
      long = { lamp, film, form: form.text };
    }
    none(drawn.slice(0, 12), `each of the ${CHURN} photometric assets, operator transitions and played forms is drawn in the one process`);

    const after = readingOf(replies[replies.length - 1], `after ${CHURN} of each`);
    console.log(`PROOF ${ID.ac5} after ${CHURN} of each: ${short(after.gauges.filter((g) => Object.values(HOLDERS).includes(g.name as never)), 2000)}`);
    none([
      ...holderProblems(after, HOLDERS.ies, CHURN, 'photometric assets'),
      ...holderProblems(after, HOLDERS.transitions, CHURN, 'operator transitions'),
      ...holderProblems(after, HOLDERS.forms, CHURN, 'played forms'),
    ], `each holder after ${CHURN} of its entries, read from its gauge, within its declared bounds`);

    const fresh = scratch();
    const lastSha = store(fresh, iesFile(LAST));
    const freshPage = join(fresh, 'page');
    const again = runShow(bins('deep-show'), showScenario(fresh, [LAMP_DOC, FILM_DOC, FORM_DOC], [
      showCall(LAMP_DOC, lampDoc(lastSha), LAMP_SIZE), renderBack(LAMP_DOC, 1, LAMP_SIZE),
      showCall(FILM_DOC, filmDoc(LAST), FILM_SIZE), evalAtCut(FILM_DOC),
      showCall(FORM_DOC, formDoc(LAST), FORM_SIZE), pageExport(FORM_DOC, freshPage),
    ]), 'the last of each in a fresh deep-show process');
    const freshForm = pageRest(again[5]!, freshPage, 'the last played form in a fresh process');
    const differs: string[] = [];
    if (snapshotSha(again[1]!) !== long.lamp) differs.push(`photometric asset ${CHURN} (${shas[LAST]}): the long process draws ${long.lamp}, a fresh process ${short(snapshotSha(again[1]!) ?? again[1])}`);
    if (snapshotSha(again[3]!) !== long.film) differs.push(`operator transition ${CHURN} (threshold ${threshold(LAST)}): the long process's frame at the cut is ${long.film}, a fresh process's ${short(snapshotSha(again[3]!) ?? again[3])}`);
    if (freshForm.problem || freshForm.text !== long.form) differs.push(`played form ${CHURN} (ball at ${height(LAST)} m): the long process's page rests at ${long.form}, a fresh process's at ${freshForm.problem ?? freshForm.text}`);
    none(differs, 'the last of each reads the same in the long process as in a fresh one');
  }, 7_200_000);
});
