import { makeWorld, req, startHub, trustRepo, type Draft, type Hub, type World } from '../322/helpers.ts';
import {
  ASK, SCENE_FILE, Session, cleanup, evidenceText, judged, judgedBy, lastPos, must, openTask, outcomeOf, prerequisites, sayRuns, sayVerdicts, specYaml,
  type DocCheck, type Ev, type Line,
} from '../1723/helpers.ts';

export { Session, cleanup, evidenceText, judged, judgedBy, lastPos, must, outcomeOf, prerequisites, sayRuns, sayVerdicts, type Ev, type Line };

export const AC2 = '#1724.49880eed';
export const TEST_MS = 1_200_000;

export const DOC = `01JB1724A2B${'0'.repeat(14)}1`;
export const SLAB = 'slab';
export const CRATE = 'crate';
export const FLOATING_CODE = 'geometry.floating';

type V3 = [number, number, number];
const SLAB_TOP = 0.2;
const CRATE_SIZE = 0.5;
const restingY = SLAB_TOP + CRATE_SIZE / 2;
export const RESTING_MOVED: V3 = [0.5, restingY, 0];
export const FLOATING_MOVED: V3 = [0, restingY + 0.2, 0];

export function litScene(): Line {
  return {
    format: 1, profile: 'scene', title: 'A crate on a slab', description: 'A lit scene of first-party kinds: a #1724 acceptance fixture.', size: [640, 480],
    requires: { modules: { scene3d: '^1' } }, camera: 'cam',
    items: {
      cam: { id: 'cam', name: 'Camera', kind: 'camera@1', order: 'a0', params: { projection: 'perspective', position: [0, 1.5, 6], target: [0, 0.4, 0], fov: 45, near: 0.1, far: 50 } },
      sun: { id: 'sun', name: 'Sun', kind: 'light.sun@1', order: 'a1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
      [SLAB]: { id: SLAB, name: 'Slab', kind: 'mark.box@1', order: 'a2', params: { size: [6, SLAB_TOP, 6] }, at: { pos: [0, SLAB_TOP / 2, 0] } },
      [CRATE]: { id: CRATE, name: 'Crate', kind: 'mark.box@1', order: 'a3', params: { size: [CRATE_SIZE, CRATE_SIZE, CRATE_SIZE] }, at: { pos: [0, restingY, 0] } },
    },
  };
}

export const VALIDATE: DocCheck = { name: 'scene-valid', kind: 'document.validate', doc: DOC, input: {} };
export const AUDIT: DocCheck = { name: 'scene-audit', kind: 'geometry.audit', doc: DOC, input: { scope: 'scene', support: { floating: [SLAB, 'cam', 'sun'] } } };
export const DETERMINISM: DocCheck = { name: 'scene-determinism', kind: 'document.determinism', doc: DOC, input: { at_times: ['0s'], compare: 'same_machine' } };
export const THREE = [VALIDATE, AUDIT, DETERMINISM] as const;

export const DRAFT: Draft = {
  ask: ASK,
  requirements: [
    req('R1', 'The scene document is valid', { check: VALIDATE.name }),
    req('R2', 'Every item of the scene rests on something but the slab', { check: AUDIT.name }),
    req('R3', 'The scene draws the same seeking as playing', { check: DETERMINISM.name }),
  ],
  deliverables: [SCENE_FILE],
  budget: null,
};

export async function openWorld(): Promise<{ w: World; hub: Hub }> {
  const w = makeWorld({ drafts: [DRAFT], spec: specYaml(THREE) });
  await trustRepo(w, true);
  return { w, hub: await startHub(w) };
}

export interface Called { tool: string; isError: boolean; value: any }
export async function call(s: Session, tool: string, args: Line, who: string): Promise<Called> {
  const o = await s.mcp(tool, args);
  must(!o.isError, `${who} ${tool} ${JSON.stringify(args).slice(0, 300)} must be answered without isError: ${JSON.stringify(o.value ?? o.reply).slice(0, 1200)}`);
  return { tool, isError: o.isError, value: o.value };
}

export async function showThenMove(s: Session, to: V3, who: string): Promise<number> {
  const shown = await call(s, 'deep_show', { doc: DOC, document: JSON.stringify(litScene()) }, who);
  must(shown.value?.outcome === 'presented', `${who} the whole revision of doc ${DOC} must be presented: ${JSON.stringify(shown.value).slice(0, 1200)}`);
  const base = Number(shown.value.rev);
  const patch = { patch: `01JB1724P2B${'0'.repeat(14)}1`, doc: DOC, base, reason: 'move the crate', ops: [{ op: 'set', id: CRATE, path: `items/${CRATE}/at/pos`, value: to }] };
  const moved = await call(s, 'deep_show', { doc: DOC, patch: JSON.stringify(patch) }, who);
  must(moved.value?.outcome === 'applied' && Number(moved.value?.rev) === base + 1, `${who} the patch moving ${CRATE} to ${JSON.stringify(to)} must be applied as revision ${base + 1}: ${JSON.stringify(moved.value).slice(0, 1200)}`);
  return base + 1;
}

export interface Judged { claim: string; events: Ev[]; ran: Called[] }
export async function claimAndRunEach(hub: Hub, s: Session, who: string): Promise<Judged> {
  await s.write(SCENE_FILE, `${JSON.stringify(litScene(), null, 2)}\n`);
  const made = await call(s, 'deep_claim', {}, who);
  const claim = String(made.value?.claim ?? '');
  must(/^claim:/.test(claim), `${who} deep_claim must answer the claim's handle: ${JSON.stringify(made.value).slice(0, 900)}`);
  const ran: Called[] = [];
  for (const c of THREE) ran.push(await call(s, 'deep_run', { check: c.name, claim }, who));
  return { claim, events: await judged(hub, claim, AUDIT.name), ran };
}

export const runsOf = (events: readonly Ev[], claim: string): { check: string; run: string; finished: Ev | undefined }[] =>
  events.filter((e) => e.kind === 'run.started' && e.data.claim === claim)
    .map((e) => ({ check: String(e.data.check), run: String(e.data.run), finished: events.find((f) => f.kind === 'run.finished' && f.data.run === e.data.run) }));

export const namesItem = (text: string, item: string): boolean => new RegExp(`\\b${item}\\b`).test(text);

export async function openSession(who: string): Promise<{ w: World; hub: Hub; s: Session }> {
  prerequisites(who);
  const { w, hub } = await openWorld();
  const s = new Session(w);
  await openTask(hub, s, who);
  return { w, hub, s };
}
