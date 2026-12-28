import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu, type Picture } from '../2773/helpers.ts';
import { brushedBall } from './fixtures.ts';
import { AC, realtimeAndFinal, within, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const BRIGHT = 0.8;
interface Highlight { ratio: number; degrees: number }

function highlightOf(picture: Picture): Highlight {
  const pixels = Array.from({ length: picture.width * picture.height }, (_, k) => ({ x: k % picture.width, y: -Math.floor(k / picture.width) }));
  const light = pixels.map(({ x, y }) => picture.at(x, -y, 0));
  const edge = BRIGHT * light.reduce((most, v) => Math.max(most, v), 0);
  const over = light.map((v) => Math.max(0, v - edge));
  const total = over.reduce((sum, v) => sum + v, 0);
  const mean = (of: (p: { x: number; y: number }) => number): number => pixels.reduce((sum, p, k) => sum + over[k]! * of(p), 0) / total;
  const [cx, cy] = [mean((p) => p.x), mean((p) => p.y)];
  const [xx, xy, yy] = [mean((p) => (p.x - cx) ** 2), mean((p) => (p.x - cx) * (p.y - cy)), mean((p) => (p.y - cy) ** 2)];
  const middle = (xx + yy) / 2; const apart = Math.hypot((xx - yy) / 2, xy);
  return { ratio: Math.sqrt((middle + apart) / (middle - apart)), degrees: (Math.atan2(2 * xy, xx - yy) * 90) / Math.PI };
}
const degreesBetweenAxes = (a: number, b: number): number => Math.abs(((a - b + 270) % 180) - 90);
const told = (h: Highlight): string => `${fmt(h.ratio)} times as long as wide at ${fmt(h.degrees)}°`;

function highlightsOff(planted?: Planted): string[] {
  const out = dir();
  const [drawn, traced] = realtimeAndFinal(gpu(), out, brushedBall(out), 'brushed_ball', planted).map(highlightOf);
  const read = traced!.ratio <= 1.1 ? 'round' : 'stretched';
  const failing = [
    ...(degreesBetweenAxes(traced!.degrees, drawn!.degrees) <= 5 ? [] : ['its long axis is more than 5° away']),
    ...(within(0.1, traced!.ratio, drawn!.ratio) ? [] : ['the ratio of its axes is more than 10% off']),
  ];
  return failing.map((why) => `brushed_ball's highlight is ${read} in the final, ${told(traced!)}, and ${told(drawn!)} in the real-time frame: ${why}`);
}

describe(`${AC[3]} a metal sphere with anisotropy 0.9 under a sun with no angle`, () => {
  it(`${AC[3]} its highlight's long axis in a final is within 5° of the real-time frame's, with the ratio of its axes within 10%`, () => {
    none(highlightsOff(), 'the brushed highlight');
  }, TIMEOUT);

  it(`${AC[3]} a planted final with a round highlight fails, naming the part`, () => {
    failsNaming(highlightsOff('final_round_highlight'), 'brushed_ball\'s highlight is round', '--planted final_round_highlight');
  }, TIMEOUT);
});
