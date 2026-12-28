import { describe, it } from 'vitest';
import { BALL, FINAL_FRAME, RAYS_FRAME, drawing, yard, type Yard } from './fixtures.ts';
import { AC, arr, frameOf, none, obj, requireMetal, runGpu, runWithRays, shown, useBin, useDir, useMergeBaseGpu, type JsonObject } from './helpers.ts';

const gpu = useBin('deep-gpu');
const mergeBase = useMergeBaseGpu();
const dir = useDir();
interface Fixture { what: string; scene: Yard; fields: JsonObject }
const RASTER: Fixture[] = [
  { what: 'the yard through camera A', scene: {}, fields: {} }, { what: 'the yard through camera B', scene: { through: 'cam_b' }, fields: {} },
  { what: 'the mirror floor', scene: { floor: 'mirror' }, fields: {} }, { what: 'the calm pond', scene: { floor: 'pond' }, fields: {} },
];
const TRACED: Fixture[] = [
  { what: 'the frame with rays on', scene: { floor: 'traced' }, fields: RAYS_FRAME }, { what: 'the final at 1,024 samples', scene: { floor: 'traced' }, fields: FINAL_FRAME },
];
const TARGETS = ['final', 'linear', 'ids'] as const;
const OWN_PASSES = ['color', 'hidden_depth', 'hidden_view'];

describe(`${AC[9]} what an empty leaves_out changes, and what a left-out ball costs its camera`, () => {
  it(`${AC[9]} with leaves_out empty, and with no such field, every fixture draws the merge base's frame byte for byte, and with the ball left out the yard doesn't`, () => {
    requireMetal();
    const out = dir(); const base = mergeBase();
    const parted = (fixtures: Fixture[], run: typeof runGpu): string[] => {
      const draw = (bin: string, extra: Yard): JsonObject[] => run(bin, out, fixtures.map((f) => drawing(out, yard({ ...f.scene, ...extra }), f.fields)));
      const [before, absent, empty] = [draw(base.bin, {}), draw(gpu(), {}), draw(gpu(), { leavesOut: [] })];
      return fixtures.flatMap(({ what }, i) => TARGETS.flatMap((target) => ([['no leaves_out', absent], ['leaves_out empty', empty]] as const).flatMap(([field, replies]) => {
        const [is, was] = [frameOf(replies[i]!, `${what} with ${field}`)[target], frameOf(before[i]!, `${what} at the merge base`)[target]];
        return typeof was === 'string' && is === was ? [] : [`${what} with ${field}: its ${target} target is ${shown(is)}, and ${shown(was)} at the merge base ${base.sha.slice(0, 12)}`];
      })));
    };
    const [left] = runGpu(gpu(), out, [drawing(out, yard({ leavesOut: [BALL.id] }))]).map((reply) => frameOf(reply, 'the yard with the ball left out'));
    const [plain] = runGpu(base.bin, out, [drawing(out, yard())]).map((reply) => frameOf(reply, 'the yard at the merge base'));
    none([
      ...parted(RASTER, runGpu), ...parted(TRACED, runWithRays),
      ...TARGETS.filter((target) => left![target] === plain![target]).map((target) => `the yard with leaves_out naming the ${BALL.id} still draws the merge base's ${target} target`),
    ], 'the fixtures against the merge base');
  });

  it(`${AC[9]} the ball camera A leaves out adds no triangle to the color pass or to its own hidden view's passes: the frame's draws are those of the yard with the ball removed`, () => {
    requireMetal();
    const out = dir();
    const [left, kept, bare] = runGpu(gpu(), out, [yard({ leavesOut: [BALL.id], hiddenView: 0.4 }), yard({ leavesOut: [], hiddenView: 0.4 }), yard({ ball: false })].map((d) => drawing(out, d, { counts: true })))
      .map((reply, i) => arr(frameOf(reply, `frame ${i}`)['draws'], `frame ${i}: draws`).map((d) => obj(d, `frame ${i}: a draw`)).filter((d) => OWN_PASSES.includes(String(d['pass']))));
    const ofBall = (rows: JsonObject[]): JsonObject[] => rows.filter((d) => d['of'] === BALL.id || d['mesh'] === BALL.id);
    none([
      ...OWN_PASSES.filter((pass) => !ofBall(kept!).some((d) => d['pass'] === pass)).map((pass) => `with leaves_out empty the ${pass} pass issues no draw of the ${BALL.id}`),
      ...ofBall(left!).map((d) => `camera A leaves the ${BALL.id} out, and its frame still issues ${shown(d)}`),
      ...(JSON.stringify(left) === JSON.stringify(bare) ? [] : [`camera A's frame issues ${shown(left!, 900)}, and ${shown(bare!, 900)} with the ball removed`]),
    ], 'the draws of camera A\'s own passes');
  });
});
