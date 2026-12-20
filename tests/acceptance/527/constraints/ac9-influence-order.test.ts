import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, framesOf, marker, matrixAt, none, pathChannel, replies, requireMetal, rigged, sameValues, sceneDoc, seconds, timeOf, useBin, useDir, valuesOf, view3d, writeJson, type JsonObject, type Rigged } from './helpers.ts';
import { BALL_KEYS, FIGURE, INFLUENCE, RAD, SPAN_S, angle, axisOf, influenceAt, pathAt, placeOf, sub } from './reference.ts';

const FPS = 10;
const FRAMES = SPAN_S * FPS;
const NAME = 'gaze';
const HEAD = 'items/figure#head/world';
const PATHS = [HEAD, 'items/figure#neck/world'];
const PLAN = [10, 17, 11, 3, 9, 16, 12, 0, 19, 8, 13, 6, 18, 5, 14, 2, 15, 7, 1, 4];

const docOf = (rig: Rigged, aimed: boolean): JsonObject => sceneDoc({
  id: `influence-order-527-${aimed ? 'aimed' : 'masked'}`, title: `A head that follows a rolling ball${aimed ? ' as its look_at fades out and back' : ', its look_at masked'}`, rig, fps: FPS,
  items: { ball: marker(BALL_KEYS[0]!.v) },
  channels: { roll: pathChannel('items/ball/at/pos', BALL_KEYS) },
  ...(aimed ? {
    constraints: {
      [NAME]: {
        owner: 'figure#head', kind: 'look_at', target: 'ball', axis: [0, 0, 1], up: [0, 1, 0], limits: { yaw: [-85, 85], pitch: [-85, 85] },
        influence: { keys: Object.fromEntries(INFLUENCE.map((k, i) => [`k${i}`, { t: seconds(k.t), value: k.value, interp: k.interp }])) },
      },
    },
  } : {}),
});

describe(AC[9], () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const failures = (planted?: string): string[] => {
    const rig = rigged(dir(), 'figure', FIGURE, 'a head on a neck');
    const aimed = writeJson(dir(), 'aimed', docOf(rig, true));
    const masked = writeJson(dir(), 'masked', docOf(rig, false));
    const what = planted ?? 'the program';
    const out = replies(gpu(), dir(), [
      view3d({ doc: masked, rig, fps: FPS, from: 0, frames: FRAMES, evaluate: PATHS }),
      view3d({ doc: aimed, rig, fps: FPS, from: 0, frames: FRAMES, evaluate: PATHS }),
      view3d({ doc: aimed, rig, fps: FPS, from: 0, frames: FRAMES, evaluate: PATHS, plan: PLAN }),
    ], planted);
    const [bare, played, seeked] = [framesOf(out[0]!, `${what}, the masked document`), framesOf(out[1]!, `${what}, played`), framesOf(out[2]!, `${what}, seeked`)];
    if (typeof bare === 'string' || typeof played === 'string' || typeof seeked === 'string') return [`the constraint ${NAME} on figure#head went unread: ${[bare, played, seeked].filter((x) => typeof x === 'string').join('; ')}`];
    const reached = (n: number): string => { const k = PLAN.indexOf(n); return k === 0 ? 'opened' : `reached by a seek from frame ${PLAN[k - 1]}`; };
    return Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => {
      const t = n / FPS;
      const at = timeOf(n, FPS);
      const w = influenceAt(t);
      const out: string[] = [];
      if (!sameValues(seeked.get(n), played.get(n), PATHS)) out.push(`${what}: the constraint ${NAME} on figure#head at ${at} (influence ${w}) ${reached(n)} reads ${JSON.stringify(valuesOf(seeked.get(n))[HEAD])}, played ${JSON.stringify(valuesOf(played.get(n))[HEAD])}`);
      if (w === 0) {
        for (const [how, frames] of [['played', played], [reached(n), seeked]] as const) {
          if (!sameValues(frames.get(n), bare.get(n), PATHS)) out.push(`${what}: the constraint ${NAME} at influence 0 at ${at}, ${how}, leaves figure#head and figure#neck at ${JSON.stringify(PATHS.map((p) => valuesOf(frames.get(n))[p]))}, not bit for bit the masked document's ${JSON.stringify(PATHS.map((p) => valuesOf(bare.get(n))[p]))}`);
        }
      }
      if (w === 1) {
        const ball = pathAt(BALL_KEYS, t);
        for (const [how, frames] of [['played', played], [reached(n), seeked]] as const) {
          const head = matrixAt(frames.get(n), HEAD);
          const off = head ? angle(axisOf(head, 2), sub(ball, placeOf(head))) : NaN;
          if (!(off <= RAD)) out.push(`${what}: the constraint ${NAME} at influence 1 at ${at}, ${how}, aims figure#head ${off} rad off the ball at ${JSON.stringify(ball)}`);
        }
      }
      return out;
    });
  };

  it(`${AC[9]} a head look_at whose influence animates from 1 to 0 and back aims at the moving ball wherever it is 1 and, wherever it is 0, equals bit for bit the same document with the constraint masked, at 20 sampled times played and reached by seeks across the fade, the seeked frames equal to the played ones; the twin that drops reads at influence 0 lags a frame after a seek and fails naming the constraint`, () => {
    requireMetal();
    none(failures(), 'the look_at declares its reads at every influence');
    failsNaming(failures('influence_zero_drops_reads'), [NAME], 'influence_zero_drops_reads');
  }, TIMEOUT);
});
