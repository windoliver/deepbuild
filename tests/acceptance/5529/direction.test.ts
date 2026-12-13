import { describe, it } from 'vitest';
import { useDir, useShow } from '../433/helpers.ts';
import { useGpu } from '../1634/helpers.ts';
import { AC, SLOW, SURFACE, direction, failsOn, holds, holdsAll, litSide, observe, showDirections, showItems } from './helpers.ts';

const show = useShow();
const gpu = useGpu();
const dir = useDir();

describe(`${AC[2]} the direction the light travels and the side of a plate it lights`, () => {
  it(`${AC[2]} the light travels +Z at identity, −X at input yaw +90° and −Y at pitch −90° within 0.00001 per component, and a matte plate facing the source is lit at 2 m and 20 m while its back face receives none`, () => {
    holds(direction(showDirections(show(), dir())), 'the evaluated direction of travel');
    holds(litSide(gpu(), dir(), showItems(show(), dir())), 'the lit side of the matte plates');
  }, SLOW);

  it(`${AC[2]} the planted ${SURFACE.planted.reversed} travels toward the source and fails the direction and the lit side, naming each case and plate, and passes the expanded item`, () => {
    const o = observe(show(), gpu(), dir(), SURFACE.planted.reversed);
    failsOn(o.direction, ['sun_identity', 'sun_yaw_90', 'sun_pitch_minus_90'], `the planted ${SURFACE.planted.reversed}`);
    failsOn(o.lit, ['plate_2m', 'plate_20m'], `the planted ${SURFACE.planted.reversed}`);
    holdsAll(o, ['one', 'illuminance', 'diameter'], `the planted ${SURFACE.planted.reversed}`);
  }, SLOW);
});
