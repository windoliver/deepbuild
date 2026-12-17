import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, none, useBuilds, useCertificate, useChildren, useCleanup, useClosers, useTemp } from '../549/helpers.ts';
import { bins, prebuild } from '../275/helpers.ts';
import { AC, appDrawn, frameFailures, inMatch, liveFrames, placesDrawn } from './helpers.ts';

prebuild(() => { bins(); });
const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
const closing = useClosers();
const temp = useTemp();

describe(`${AC[1]} the web player's frames in a live match with the app draw its own copy's logic arrays`, () => {
  it(`${AC[1]} in a lockstep two-seat arena match between the app and the web player, every web frame draws its copy's latest step with each mover where the app copy draws it at that step, so the movers move as the copy steps`, async () => {
    const live = await liveFrames({ builds, certs, temp, closing, what: 'AC1' });
    const frames = inMatch(live);
    const drawn = await appDrawn(builds.show(), live, frames, 'AC1');
    expect(placesDrawn(frames, drawn, 'mover1'), 'the app copy draws mover1 at more than one place over the steps the web frames show').toBeGreaterThan(1);
    none(frameFailures(frames, drawn), 'the web player\'s frames against the app copy\'s at the same step');
  }, TIMEOUT);
});
