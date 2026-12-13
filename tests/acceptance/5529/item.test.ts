import { describe, it } from 'vitest';
import { useDir, useShow } from '../433/helpers.ts';
import { useGpu } from '../1634/helpers.ts';
import { AC, SLOW, SURFACE, diameter, failsOn, holds, holdsAll, illuminance, observe, oneSun, showItems } from './helpers.ts';

const show = useShow();
const gpu = useGpu();
const dir = useDir();

describe(`${AC[1]} the sun's illuminance and angular diameter`, () => {
  it(`${AC[1]} at identity Intensity 12,000 and LightSourceAngle 0.8° expand to one light.sun@1 of 12,000 lx and a 0.8° diameter, and with both omitted to 10 lx and 0.5357°, each within 0.0001, with no power or range`, () => {
    const items = showItems(show(), dir());
    holds(oneSun(items), 'one light.sun@1 per word, with no power or range');
    holds(illuminance(items), 'the expanded illuminance');
    holds(diameter(items), 'the expanded angular diameter');
  }, SLOW);

  it(`${AC[1]} the planted ${SURFACE.planted.lumens} fails the expanded illuminance, naming Intensity, and passes the diameter, the direction and the lit side`, () => {
    const o = observe(show(), gpu(), dir(), SURFACE.planted.lumens);
    failsOn(o.illuminance, ['Intensity', 'sun_written', 'sun_defaults'], `the planted ${SURFACE.planted.lumens}`);
    holdsAll(o, ['one', 'diameter', 'direction', 'lit'], `the planted ${SURFACE.planted.lumens}`);
  }, SLOW);

  it(`${AC[1]} the planted ${SURFACE.planted.halved} fails the expanded diameter, naming LightSourceAngle, and passes the illuminance, the direction and the lit side`, () => {
    const o = observe(show(), gpu(), dir(), SURFACE.planted.halved);
    failsOn(o.diameter, ['LightSourceAngle', 'sun_written', 'sun_defaults'], `the planted ${SURFACE.planted.halved}`);
    holdsAll(o, ['one', 'illuminance', 'direction', 'lit'], `the planted ${SURFACE.planted.halved}`);
  }, SLOW);
});
