import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, failsNaming, useBuilds, useCertificate, useChildren, useCleanup, useClosers, useTemp } from '../549/helpers.ts';
import { bins, prebuild } from '../275/helpers.ts';
import { AC, PLANTED, appDrawn, frameFailures, inMatch, liveFrames, placesDrawn } from './helpers.ts';

prebuild(() => { bins(); });
const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useChildren();
const closing = useClosers();
const temp = useTemp();

describe(`${AC[2]} a planted web player that draws the document's baked track during a match`, () => {
  it(`${AC[2]} ${PLANTED}'s frames in the lockstep arena match with the app fail the frame check, naming a mover and a frame`, async () => {
    const live = await liveFrames({ builds, certs, temp, closing, planted: PLANTED, what: 'AC2 planted' });
    const frames = inMatch(live);
    const drawn = await appDrawn(builds.show(), live, frames, 'AC2 planted');
    expect(placesDrawn(frames, drawn, 'mover1'), 'the app copy draws mover1 at more than one place over the steps the web frames show').toBeGreaterThan(1);
    failsNaming(frameFailures(frames, drawn), [/\bmover[12]\b/, /\bframe \d+\b/], `${PLANTED} in the lockstep arena match`);
  }, TIMEOUT);
});
