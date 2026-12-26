import { describe, it } from 'vitest';
import { BALL, CARD, SIZE, drawing, yard, type Through } from './fixtures.ts';
import { AC, none, requireMetal, runGpu, shotsOf, useBin, useDir, frameOf, pickAt, shown, type JsonObject } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const HELD_BY_A = [[], [BALL.id], ['walker'], [BALL.id, CARD]] as const;
const CLICK_AT_BALL: JsonObject = { clicks: [{ frame: 0, at: [SIZE[0] / 2, SIZE[1] / 2] }] };
const TARGETS = ['final', 'linear', 'ids'] as const;

describe(`${AC[4]} a second camera that leaves nothing out`, () => {
  it(`${AC[4]} camera B's frame is byte-identical whatever camera A's leaves_out holds, an item or a collection, and a pick at the ball's centre returns the ball through B and the card through A`, () => {
    requireMetal();
    const out = dir();
    const draw = (through: Through): JsonObject[] => runGpu(gpu(), out, HELD_BY_A.map((leavesOut) => drawing(out, yard({ leavesOut, through }), CLICK_AT_BALL)));
    const [throughA, throughB] = [draw('cam_a'), draw('cam_b')];
    const { plain } = shotsOf(out, { plain: drawing(out, yard({ through: 'cam_b' })) }, (calls) => runGpu(gpu(), out, calls));
    const bytes = (reply: JsonObject, what: string): string => TARGETS.map((t) => `${t} ${String(frameOf(reply, what)[t])}`).join(', ');
    const before = bytes(plain.reply, 'camera B before the field');
    none([
      ...(plain.held(BALL.id) > 0 ? [] : [`camera B draws no pixel of the ${BALL.id}`]),
      ...HELD_BY_A.flatMap((held, i) => {
        const what = `with cam_a's leaves_out ${shown([...held])}`; const [a, b] = [throughA[i]!, throughB[i]!];
        const behind = held.length === 0 ? BALL.id : held.some((id) => id === CARD) ? null : CARD;
        return [
          ...(bytes(b, what) === before ? [] : [`${what}, camera B's frame reads ${bytes(b, what)}, not ${before}`]),
          ...(pickAt(b, what) === BALL.id ? [] : [`${what}, a pick at the ball's centre through camera B returns ${String(pickAt(b, what))}, not the ${BALL.id}`]),
          ...(behind === null || pickAt(a, what) === behind ? [] : [`${what}, a pick at the ball's centre through camera A returns ${String(pickAt(a, what))}, not the ${behind}`]),
        ];
      }),
    ], 'the ball through camera B, and the pick through each camera');
  });
});
