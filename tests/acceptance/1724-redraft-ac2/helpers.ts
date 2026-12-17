import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ulid } from '../26/helpers.ts';
import { REPO, makeWorld, must, startHub, type Ev, type Hub, type Line, type World } from '../322/helpers.ts';
import { Session, evidenceText, judged, judgedBy, outcomeOf, prerequisites, runsOfCheck, sayRuns, sayVerdicts, specYaml, type DocCheck } from '../1723/helpers.ts';

export { cleanup } from '../1723/helpers.ts';
export { evidenceText, judgedBy, outcomeOf, runsOfCheck, sayRuns, sayVerdicts, type Ev, type Hub, type World };

export const AC2 = '#1724.49880eed';
export const TEST_MS = 1_200_000;

export const DOC = `01JB1724A${'0'.repeat(16)}2`;
export const FLOATING_ITEM = 'crate';
export const SLAB_TOP = 0.2;
const CRATE = 0.6;
const RESTING: [number, number, number] = [-2, SLAB_TOP + CRATE / 2, 0];
const MOVED_RESTING: [number, number, number] = [-1, SLAB_TOP + CRATE / 2, 0];
const MOVED_FLOATING: [number, number, number] = [-1, SLAB_TOP + CRATE / 2 + 0.2, 0];

export const CHECKS: readonly DocCheck[] = [
  { name: 'scene-valid', kind: 'document.validate', doc: DOC, input: {} },
  { name: 'scene-audit', kind: 'geometry.audit', doc: DOC, input: { scope: 'scene', support: { floating: ['slab'] } } },
  { name: 'scene-determinism', kind: 'document.determinism', doc: DOC, input: {} },
];
export const CHECK_NAMES = CHECKS.map((c) => c.name);
export const AUDIT = 'scene-audit';

const MODEL_FILE = 'assets/Box.glb';
const LOOK_FILE = 'assets/physical_neutral.json';
const MODEL_SOURCE = join(REPO, 'tests', 'acceptance', '1729', 'fixtures', 'Box.glb');
const LOOK_SOURCE = join(REPO, 'packs', 'studio-1.0.0', 'looks', 'physical_neutral.json');
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const BOX_LICENSE: Line = { id: 'CC-BY-4.0', terms: 'https://creativecommons.org/licenses/by/4.0/legalcode', shareable: true, credit: 'Box: © Cesium, CC BY 4.0' };
const LOOK_LICENSE: Line = { id: 'Apache-2.0', terms: 'https://www.apache.org/licenses/LICENSE-2.0', shareable: true, credit: 'studio@1 physical_neutral' };

export const PROMPT = 'build a lit studio scene of a crate, a tower and a box model on a slab, then claim it';

function scene(model: string, look: string): Line {
  const items: Record<string, Line> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.8, 0], orbit: { azimuth: 30, elevation: 20, distance: 14 }, fov: 45, near: 0.1, far: 200 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1] }, at: { rot: [-40, 25, 0] } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.3, 0.3, 1], low: [0.3, 0.3, 0.3, 1], ambient_top: [0.4, 0.4, 0.4], ambient_low: [0.2, 0.2, 0.2] } },
    slab: { kind: 'mark.box@1', params: { size: [8, SLAB_TOP, 8] }, at: { pos: [0, SLAB_TOP / 2, 0] } },
    crate: { kind: 'mark.box@1', params: { size: [CRATE, CRATE, CRATE] }, at: { pos: RESTING } },
    tower: { kind: 'composites.tower@1', params: { width: 2, height: 4, merlons: 3 }, at: { pos: [2, SLAB_TOP, -2] } },
    model: { kind: 'mesh.asset@1', params: { sha256: model, node: { scene: 0 } }, at: { pos: [0, SLAB_TOP + 0.5, 2] } },
  };
  let k = 0;
  const ordered = Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { id, name: id, order: `a${String(k++).padStart(3, '0')}`, ...item }]));
  return {
    format: 1, profile: 'scene', title: 'A studio slab', description: 'A crate, a tower and a box model resting on a slab in a studio look.',
    size: [640, 400], camera: 'cam', requires: { modules: { scene3d: '^1', building: '^1' } }, packs: ['deepbuild/composites@1.0.0'],
    look: { asset: 'physical_neutral@1' },
    assets: { model: { sha256: model, kind: 'mesh', license: BOX_LICENSE }, physical_neutral: { sha256: look, license: LOOK_LICENSE } },
    items: ordered,
  };
}

export interface SceneRun { w: World; hub: Hub; claim: string; events: Ev[] }

async function stored(s: Session, path: string, sha: string, kind: string): Promise<void> {
  const o = await s.mcp('deep_evidence', { path, kind, origin: null });
  must(!o.isError && o.value?.sha256 === sha, `BLOCKED: deep_evidence of ${path} must store it by its hash ${sha}: ${JSON.stringify(o.value ?? o.reply).slice(0, 800)}`);
}

async function moved(s: Session, to: [number, number, number]): Promise<void> {
  const patch = { patch: ulid(), doc: DOC, base: 1, reason: 'move the crate along the slab', ops: [{ op: 'set', id: FLOATING_ITEM, path: `items/${FLOATING_ITEM}/at/pos`, value: to }] };
  const o = await s.mcp('deep_show', { doc: DOC, patch: JSON.stringify(patch) });
  must(!o.isError && o.value?.outcome === 'applied' && o.value?.rev === 2, `BLOCKED: the patch moving ${FLOATING_ITEM} must be applied as revision 2: ${JSON.stringify(o.value ?? o.reply).slice(0, 1200)}`);
}

export async function sceneRun(twin: boolean, who: string): Promise<SceneRun> {
  prerequisites(who);
  const w = makeWorld({ drafts: [], spec: specYaml(CHECKS), claudeTrust: true });
  mkdirSync(join(w.repo, 'assets'), { recursive: true });
  copyFileSync(MODEL_SOURCE, join(w.repo, MODEL_FILE));
  copyFileSync(LOOK_SOURCE, join(w.repo, LOOK_FILE));
  const model = sha256(readFileSync(MODEL_SOURCE));
  const look = sha256(readFileSync(LOOK_SOURCE));
  const hub = await startHub(w);
  const s = new Session(w);
  await s.start();
  await s.typed(PROMPT);
  await stored(s, MODEL_FILE, model, 'model');
  await stored(s, LOOK_FILE, look, 'look');
  await s.show(DOC, scene(model, look), who);
  await moved(s, twin ? MOVED_FLOATING : MOVED_RESTING);
  const claimed = await s.mcp('deep_claim', { task_ref: null, attempt: null, commit: null, scope: null, predictions: null });
  const claim = String(claimed.value?.claim ?? '');
  must(!claimed.isError && claim.startsWith('claim:'), `BLOCKED: ${who} deep_claim must record a claim: ${JSON.stringify(claimed.value ?? claimed.reply).slice(0, 800)}`);
  for (const name of CHECK_NAMES) {
    const ran = await s.mcp('deep_run', { check: name, claim });
    must(!ran.isError, `BLOCKED: ${who} deep_run of ${name} must be answered without isError: ${JSON.stringify(ran.value ?? ran.reply).slice(0, 800)}`);
  }
  await s.stop(`The studio scene is shown as doc ${DOC} and claimed.`);
  const events = await judged(hub, claim, AUDIT);
  return { w, hub, claim, events };
}

export const finishedOutcomes = (events: readonly Ev[], claim: string, check: string): string[] =>
  runsOfCheck(events, claim, check).map((r) => String(r.finished?.data.outcome ?? 'unfinished'));
export const checksRunOn = (events: readonly Ev[], claim: string): string[] =>
  [...new Set(events.filter((e) => e.kind === 'run.started' && e.data.claim === claim).map((e) => String(e.data.check)))];
export const namesItem = (text: string, item: string): boolean => new RegExp(`\\b${item}\\b`).test(text);
