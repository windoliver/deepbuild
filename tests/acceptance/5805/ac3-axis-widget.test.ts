import { describe, expect, it } from 'vitest';
import {
  AXES, TIMEOUT, appDriven, cameraText, cleanUpAfterTheFile, criterion, drawnAt, eventOf, hubShowing, inputsSent, markersIn, markersMissing, none, onAReferenceMac,
  onAScreenThatDraws, picture, press, release, scopeOf, sentText, shownToTheApp, slotCameraText, stopHub, turnBetween, underTheGpuLease, useApp, type Marker,
} from './helpers.ts';
import { ORBIT, RECT, SIZE, SKY_AT, turntable } from './fixtures.ts';

const CRITERION = "The real app draws the six markers in the 3D panel's corner where `state.axes.markers` places them, and a click on +X eases the drawn view to azimuth 90°, elevation 0° over 0.4 s";
const AC = criterion(3, CRITERION);

const app = useApp();
cleanUpAfterTheFile();

const CAPTURE_MS = 2_000;
const CLICK_MS = 3_000;
const DURING_MS = [100, 200, 300];
const SETTLED_MS = 500;
const RUN_MS = 4_500;

describe(`${AC} the axis widget in the real app`, () => {
  it(`${AC} the app draws the six markers where state.axes.markers places them, and a click on +X eases the drawn view to azimuth 90°, elevation 0° over 0.4 s`, async (ctx) => {
    await onAReferenceMac(ctx);
    const bin = app();
    await onAScreenThatDraws(ctx, bin);
    const f = turntable(3, {});
    const { ran, layer, markers } = await underTheGpuLease(ctx, async () => {
      const hub = await hubShowing(f.id, RECT);
      const shown = await shownToTheApp(hub, f.id, f.document);
      const placed = markersIn(await scopeOf(hub), 'the hub\'s scope before the app runs');
      expect(placed.map((m) => m.axis).sort(), 'the hub places six markers, one per axis, for a camera with a written user block').toEqual([...AXES].sort());
      const plusX = placed.find((m) => m.axis === '+x')!;
      const report = await appDriven(ctx, bin, { hub, window: SIZE, runMs: RUN_MS, shown, inputs: [press(CLICK_MS, plusX.pos), release(CLICK_MS + 30, plusX.pos)], captureMs: [CAPTURE_MS] });
      await stopHub(hub);
      return { ran: report, layer: shown.layer, markers: placed };
    });
    const captured = ran.frames.find((fr) => fr.capture !== null && fr.slots.some((s) => s.layer === layer));
    expect(captured, `the window is captured ${CAPTURE_MS} ms into the run with the 3D layer's slot painted: ${slotCameraText(ran, layer)}; captures ${ran.frames.filter((fr) => fr.capture !== null).length}`).toBeDefined();
    const shot = picture(captured!.capture!, 'the app\'s window');
    none(markersMissing(shot, ran.scale, markers, SKY_AT, `the app's window at ${Math.round(captured!.atMs)} ms`), 'AC3 the app draws the six markers where state.axes.markers places them');

    const click = inputsSent(ran).filter((s) => eventOf(s)['type'] === 'up').at(-1);
    expect(click, `the app sends the hub the click on +X at ${placeOfPlusX(markers)}; it sent ${sentText(ran)}`).toBeDefined();
    const at = (ms: number) => drawnAt(ran, layer, click!.atMs + ms);
    const failures: string[] = [];
    let azimuth = ORBIT.azimuth;
    let elevation = ORBIT.elevation;
    for (const ms of DURING_MS) {
      const d = at(ms);
      if (d === undefined) { failures.push(`no frame ${ms} ms after the click gives the pose it drew: ${slotCameraText(ran, layer)}`); continue; }
      const late = Math.round(d.frame.atMs - click!.atMs);
      if (!(turnBetween(azimuth, d.camera.azimuth) > 0 && turnBetween(d.camera.azimuth, 90) > 0)) failures.push(`${late} ms after the click the app draws azimuth ${d.camera.azimuth}°, not on its way from ${azimuth}° to 90°`);
      if (!(d.camera.elevation < elevation && d.camera.elevation > 0)) failures.push(`${late} ms after the click the app draws elevation ${d.camera.elevation}°, not on its way from ${elevation}° to 0°`);
      azimuth = d.camera.azimuth;
      elevation = d.camera.elevation;
    }
    const end = at(SETTLED_MS);
    if (end === undefined) failures.push(`no frame ${SETTLED_MS} ms after the click gives the pose it drew: ${slotCameraText(ran, layer)}`);
    else if (!(Math.abs(turnBetween(90, end.camera.azimuth)) <= 1e-6 && Math.abs(end.camera.elevation) <= 1e-6)) failures.push(`${Math.round(end.frame.atMs - click!.atMs)} ms after the click the app draws ${cameraText(end.camera)}, not azimuth 90°, elevation 0° within 1e-6°`);
    none(failures, 'AC3 a click on +X eases the drawn view to azimuth 90°, elevation 0° over 0.4 s');
  }, TIMEOUT);
});

function placeOfPlusX(markers: readonly Marker[]): string {
  const m = markers.find((x) => x.axis === '+x');
  return m ? `(${m.pos[0].toFixed(1)}, ${m.pos[1].toFixed(1)})` : 'no place';
}
