import { describe, expect, it } from 'vitest';
import {
  CRITERIA, GRAB_EYE, GRAB_SIZE, GRAB_TARGET, PLANTED, Script, TIMEOUT, appendedOf, bakeOf, docId, failsNaming, firstStepAtOrAfter, grabDoc, grabFailures, grabJudgeFailsItsPlants,
  isObject, keptOf, none, num, obj, off, presented, runShow, secs, sub, unit, useBins, useFolders, vecOr, type Kept, type Plane, type Planted, type Swept, type V3,
} from './helpers.ts';

const ID = CRITERIA[3];
const bin = useBins(['deep-show']);
const folder = useFolders();
const DOCS: Record<Plane, string> = { ground: docId(1), view: docId(2) };
const PANEL: Record<Plane, string> = { ground: 'p1', view: 'p2' };
const STARTS: Record<Plane, number> = { ground: 1, view: 2.5 };
const CENTRE: [number, number] = [GRAB_SIZE[0] / 2, GRAB_SIZE[1] / 2];
const SWEEP: [number, number][] = [[460, 270], [540, 240], [620, 300], [520, 380], [360, 400], [260, 330]];
const AXIS: V3 = unit(sub(GRAB_TARGET, GRAB_EYE));

interface Dragged { grabStep: number; grabbed: V3 | null; swept: Swept[]; kept: Kept[]; origins: V3[] }
function read(planted?: Planted): Record<Plane, Dragged> {
  const s = new Script();
  const planes: Plane[] = ['ground', 'view'];
  const shown = planes.map((p) => s.present(DOCS[p], grabDoc(p)));
  const calls = planes.map((p) => {
    const t0 = secs(STARTS[p]) + secs(0.004);
    const down = s.pointer(PANEL[p], 'down', CENTRE, t0);
    const moves = SWEEP.map((px, i) => s.pointer(PANEL[p], 'move', px, t0 + secs(0.1 * (i + 1))));
    s.pointer(PANEL[p], 'up', SWEEP[SWEEP.length - 1]!, t0 + secs(0.1 * (SWEEP.length + 1)));
    return { down, moves, world: s.world(DOCS[p]), bake: s.bake(DOCS[p]) };
  });
  const r = runShow(bin('deep-show'), folder(), { docs: [DOCS.ground, DOCS.view], size: GRAB_SIZE, ...(planted ? { planted } : {}) }, s.calls);
  const out = {} as Record<Plane, Dragged>;
  planes.forEach((p, k) => {
    presented(r[shown[k]!]!, `the ball dragged on the ${p} plane`);
    const c = calls[k]!;
    const press = appendedOf(r[c.down]!, 'hand', `the press on the ${p} lab`).concat(...c.moves.map((m) => appendedOf(r[m]!, 'hand', 'a move'))).find((e) => isObject(e['value']) && e['value']['phase'] === 'press');
    expect(press, `the press over the ball on the ${p} lab writes a press entry of the point control`).toBeDefined();
    const grabStep = firstStepAtOrAfter(num(press!['t'], 'the press entry\'s t'));
    const swept: Swept[] = [];
    const origins: V3[] = [];
    c.moves.forEach((m, i) => {
      for (const e of appendedOf(r[m]!, 'hand', `move ${i} on the ${p} lab`)) {
        const value = obj(e['value'], 'a move entry\'s value');
        if (value['phase'] !== 'move') continue;
        const ray = obj(value['ray'], 'a move entry\'s ray');
        const [origin, dir] = [vecOr(ray['origin']), vecOr(ray['dir'])];
        expect(origin !== null && dir !== null, 'a move entry stores the pointer\'s ray').toBe(true);
        origins.push(origin!);
        swept.push({ step: firstStepAtOrAfter(num(e['t'], 'a move entry\'s t')), ray: { origin: origin!, dir: dir! }, px: SWEEP[i]! });
      }
    });
    const ball = bakeOf(r[c.world]!, `the ${p} lab's world`).bodies['ball'] ?? [];
    out[p] = { grabStep, grabbed: ball[grabStep]?.pos ?? null, swept, kept: keptOf(r[c.bake]!, `the ${p} lab's bake`), origins };
  });
  return out;
}
function judged(plane: Plane, d: Dragged): string[] {
  if (!d.grabbed) return [`the ${plane} lab's bake holds no state of the ball after step ${d.grabStep}`];
  const strays = d.origins.filter((o) => off(o, GRAB_EYE) > 1e-6).length;
  return [...(strays ? [`${strays} of the sweep's rays don't start at the camera's eye`] : []), ...grabFailures(plane, GRAB_EYE, AXIS, d.grabbed, d.grabStep, d.swept, d.kept, `plane ${plane}`)];
}
let kept: Record<Plane, Dragged> | undefined;
const clean = (): Record<Plane, Dragged> => (kept ??= read());

describe(`${ID} a grab's drag target stays on the grab's plane while the pointer sweeps across the view`, () => {
  it(`${ID} under plane: ground each drag target is on the pointer's ray and keeps the grab point's height within 1 mm`, () => {
    grabJudgeFailsItsPlants();
    none(judged('ground', clean().ground), 'six moves across 360 px of the view, the ball grabbed at its centre');
  }, TIMEOUT);

  it(`${ID} under the default view each drag target is on the pointer's ray and keeps the grab point's distance along the camera's axis within 1 mm`, () => {
    grabJudgeFailsItsPlants();
    none(judged('view', clean().view), 'six moves across 360 px of the view, the ball grabbed at its centre');
  }, TIMEOUT);

  it(`${ID} a planted grab that drags on the view plane whatever its plane says (${PLANTED.viewPlane}) fails under ground, naming the move and its height`, () => {
    grabJudgeFailsItsPlants();
    failsNaming(judged('ground', read(PLANTED.viewPlane).ground), ['under plane ground its target\'s height', /move \d at step \d+/], PLANTED.viewPlane);
  }, TIMEOUT);
});
