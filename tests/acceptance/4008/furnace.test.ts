import { it } from 'vitest';
import {
  AC, CAMERA, COAT, DIELECTRIC, DIFFUSE, RENDERERS, SHEEN, TIMEOUT, WHITE_FURNACE, ball, drawInRasterAndFinal, failsSaying, none, sceneDoc, stack, useDir, useGpu,
  type Linear, type Planted,
} from './helpers.ts';
import { unitBallAt, type Size } from './reference.ts';

const bin = useGpu();
const dir = useDir();
const SIZE: Size = [64, 64];
const SAMPLES = 4096;
const RECEIVED = 1;
const WITHIN = 0.01;
const LIT = 0.9;

function energyImbalance(renderer: string, frame: Linear): string[] {
  const over: string[] = []; const onBall: number[] = [];
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) {
    const pixel = frame.at(x, y);
    if (!pixel.every((channel) => channel <= RECEIVED + WITHIN)) over.push(`(${x}, ${y}) reads [${pixel.map((channel) => channel.toFixed(4)).join(', ')}]`);
    if (unitBallAt(SIZE, x, y)) onBall.push((pixel[0] + pixel[1] + pixel[2]) / 3);
  }
  const mean = onBall.reduce((sum, v) => sum + v, 0) / onBall.length;
  return [
    ...(over.length ? [`${renderer} sends back more than it receives at ${over.length} pixels: ${over.slice(0, 5).join('; ')}`] : []),
    ...(mean >= LIT ? [] : [`${renderer} loses the furnace's light: the ball's mean is ${mean.toFixed(4)}`]),
  ];
}
function whiteStackInTheFurnace(planted?: Planted): string[] {
  const doc = sceneDoc('white-stack', SIZE, { cam: CAMERA, sky: WHITE_FURNACE, white_stack: stack([DIFFUSE, SHEEN, COAT, DIELECTRIC]), ball: ball([0, 0, 0], 'white_stack') });
  const drawn = drawInRasterAndFinal(bin(), dir(), doc, SIZE, SAMPLES, planted);
  return RENDERERS.flatMap((renderer) => energyImbalance(renderer, drawn[renderer]));
}

it(`${AC[1]} dielectric over coat over sheen over diffuse, all white, reads at most 1.00 within 1% at every pixel in raster and in a path-traced final`, () => {
  none(whiteStackInTheFurnace(), 'the white stack in the white furnace');
}, TIMEOUT);

it(`${AC[4]} planted slabs_unattenuated sums the lobes with nothing taken from the slabs below and fails criterion 1 in raster and in a path-traced final`, () => {
  failsSaying(whiteStackInTheFurnace('slabs_unattenuated'), RENDERERS.map((renderer) => `${renderer} sends back more than it receives`), 'a stack that sums its lobes');
}, TIMEOUT);
