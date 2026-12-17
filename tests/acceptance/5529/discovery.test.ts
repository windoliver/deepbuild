import { describe, it } from 'vitest';
import { useDir, useShow } from '../433/helpers.ts';
import { AC, SLOW, SURFACE, discovery, failsOn, holds, oldPins, pinnedAt, refusal, showOldPins, showWordAndRefusal } from './helpers.ts';

const show = useShow();
const dir = useDir();

describe(`${AC[3]} discovery, a control with no mapping, and old pins`, () => {
  it(`${AC[3]} deep_kinds answers DirectionalLight with its recipe and its units, lux and degrees, and a word writing LightSourceSoftAngle is refused at its own path and not drawn`, () => {
    const { word, refused } = showWordAndRefusal(show(), dir());
    holds(discovery(word), 'discovery of DirectionalLight');
    holds(refusal(refused), 'the refusal of LightSourceSoftAngle');
  }, SLOW);

  it(`${AC[3]} the planted ${SURFACE.planted.dropped} accepts LightSourceSoftAngle and drops it, failing the refusal naming the word, while discovery still lists the mapping and units`, () => {
    const { word, refused } = showWordAndRefusal(show(), dir(), SURFACE.planted.dropped);
    failsOn(refusal(refused), ['LightSourceSoftAngle'], `the planted ${SURFACE.planted.dropped}`);
    holds(discovery(word), `discovery under the planted ${SURFACE.planted.dropped}`);
  }, SLOW);

  it(`${AC[3]} with the next minor installed beside them, documents pinned to 1.0.0 and to 1.1.0 expand their point and spot light exactly as at the base`, () => {
    holds(oldPins(showOldPins(show(), dir())), 'the old pins\' expansions');
  }, SLOW);

  it(`${AC[3]} the planted ${SURFACE.planted.rewritten} changes the 1.0.0 point light's expansion and fails, naming old_point at 1.0.0`, () => {
    failsOn(oldPins(showOldPins(show(), dir(), SURFACE.planted.rewritten)), [pinnedAt('old_point', SURFACE.old[0])], `the planted ${SURFACE.planted.rewritten}`);
  }, SLOW);
});
