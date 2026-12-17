import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, appDriven, cameraIn, cameraText, cleanUpAfterTheFile, criterion, drag, drawnAt, eventOf, hubShowing, inputsSent, none, onAReferenceMac, onAScreenThatDraws,
  sameCamera, scopesSent, sentText, shownToTheApp, slotCameraText, stopHub, turnBetween, underTheGpuLease, useApp,
} from './helpers.ts';
import { RECT, SIZE, turntable } from './fixtures.ts';

const CRITERION = "In the real app, a drag released on a `fling {decay: 0.3}` piece keeps turning after release with no further input, and the pose the app draws 0.5 s after release equals the hub's `scope` reading at that moment";
const AC = criterion(1, CRITERION);

const app = useApp();
cleanUpAfterTheFile();

const PRESS_MS = 2_000;
const STEP_MS = 20;
const STEPS = 12;
const AFTER_MS = 500;
const READ_WITHIN_MS = 50;
const RUN_MS = 4_500;

describe(`${AC} a fling in the real app`, () => {
  it(`${AC} a drag released on a fling {decay: 0.3} crate keeps turning with no further input, and the frame the app draws 0.5 s after release shows the hub's scope reading at that moment`, async (ctx) => {
    await onAReferenceMac(ctx);
    const bin = app();
    await onAScreenThatDraws(ctx, bin);
    const f = turntable(1, { fling: { decay: 0.3 } });
    const report = await underTheGpuLease(ctx, async () => {
      const hub = await hubShowing(f.id, RECT);
      const shown = await shownToTheApp(hub, f.id, f.document);
      const ran = await appDriven(ctx, bin, { hub, window: SIZE, runMs: RUN_MS, shown, inputs: drag(PRESS_MS, [300, 180], [-120, 0], STEPS, STEP_MS, 'primary') });
      await stopHub(hub);
      return { ran, layer: shown.layer };
    });
    const { ran, layer } = report;
    const sent = inputsSent(ran);
    const down = sent.find((s) => eventOf(s)['type'] === 'down');
    const up = sent.filter((s) => eventOf(s)['type'] === 'up').at(-1);
    expect(down !== undefined && up !== undefined, `the app sends the hub the drag's press and release; it sent ${sentText(ran)}`).toBe(true);
    const released = cameraIn(up!.reply, 'the hub\'s reply to the release');
    expect(Math.abs(turnBetween(cameraIn(down!.reply, 'the hub\'s reply to the press').azimuth, released.azimuth)), `the drag turns the hub's camera: at the release it is ${cameraText(released)}`).toBeGreaterThan(1);
    const later = drawnAt(ran, layer, up!.atMs + AFTER_MS);
    expect(later, `a frame ${AFTER_MS} ms after the release at ${Math.round(up!.atMs)} ms gives the pose it drew: ${slotCameraText(ran, layer)}`).toBeDefined();
    const { frame, camera } = later!;
    const meanwhile = sent.filter((s) => s.atMs > up!.atMs && s.atMs <= frame.atMs);
    expect(meanwhile.map((s) => eventOf(s)), 'no further input reaches the hub between the release and that frame').toEqual([]);
    const failures: string[] = [];
    const turned = turnBetween(released.azimuth, camera.azimuth);
    if (!(Math.abs(turned) > 1)) failures.push(`${Math.round(frame.atMs - up!.atMs)} ms after the release the app draws azimuth ${camera.azimuth}°, ${turned.toFixed(6)}° from the release's ${released.azimuth}°: the view stopped turning when the input stopped`);
    const reading = scopesSent(ran).filter((s) => s.atMs <= frame.atMs).at(-1);
    if (reading === undefined || frame.atMs - reading.atMs > READ_WITHIN_MS) {
      failures.push(`the app read no scope from the hub in the ${READ_WITHIN_MS} ms before the frame at ${Math.round(frame.atMs)} ms; its last scope read was ${reading ? `at ${Math.round(reading.atMs)} ms` : 'never'}, and it drew ${cameraText(camera)}`);
    } else {
      const off = sameCamera(camera, cameraIn(reading.reply, 'the hub\'s scope reading'));
      if (off.length > 0) failures.push(`the pose drawn ${Math.round(frame.atMs - up!.atMs)} ms after the release is not the hub's scope reading at ${Math.round(reading.atMs)} ms: ${off.join('; ')}`);
    }
    none(failures, `AC1 the fling after the release at ${Math.round(up!.atMs)} ms`);
  }, TIMEOUT);
});
