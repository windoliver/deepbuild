import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, appDriven, cameraIn, cameraText, cleanUpAfterTheFile, criterion, dist, drag, drawnAt, eventOf, fmt, hubShowing, inputsSent, none, onAReferenceMac,
  onAScreenThatDraws, sentText, shownToTheApp, slotCameraText, stopHub, turnBetween, underTheGpuLease, useApp,
} from './helpers.ts';
import { RECT, SIZE, TURN, turntable } from './fixtures.ts';

const CRITERION = 'With `drag: pan`, a secondary drag in the real app turns the view';
const AC = criterion(4, CRITERION);

const app = useApp();
cleanUpAfterTheFile();

const PRESS_MS = 2_000;
const DRAG_PX = -120;
const STEPS = 6;
const STEP_MS = 20;
const SHOWN_AFTER_MS = 400;
const RUN_MS = 3_500;

describe(`${AC} the secondary drag in the real app`, () => {
  it(`${AC} with drag: pan a secondary drag of ${Math.abs(DRAG_PX)} px sideways reaches the hub as the secondary button and turns the drawn view ${Math.abs(DRAG_PX) * TURN}° about the same target`, async (ctx) => {
    await onAReferenceMac(ctx);
    const bin = app();
    await onAScreenThatDraws(ctx, bin);
    const f = turntable(4, { drag: 'pan' });
    const { ran, layer } = await underTheGpuLease(ctx, async () => {
      const hub = await hubShowing(f.id, RECT);
      const shown = await shownToTheApp(hub, f.id, f.document);
      const report = await appDriven(ctx, bin, { hub, window: SIZE, runMs: RUN_MS, shown, inputs: drag(PRESS_MS, [300, 180], [DRAG_PX, 0], STEPS, STEP_MS, 'secondary') });
      await stopHub(hub);
      return { ran: report, layer: shown.layer };
    });
    const sent = inputsSent(ran);
    const down = sent.find((s) => eventOf(s)['type'] === 'down');
    const up = sent.filter((s) => eventOf(s)['type'] === 'up').at(-1);
    expect(down !== undefined && up !== undefined, `the app sends the hub the drag's press and release; it sent ${sentText(ran)}`).toBe(true);
    expect([eventOf(down!)['button'], eventOf(up!)['button']], `the app sends the press and the release as the secondary button; it sent ${sentText(ran)}`).toEqual(['secondary', 'secondary']);
    const from = cameraIn(down!.reply, 'the hub\'s reply to the press');
    const to = cameraIn(up!.reply, 'the hub\'s reply to the release');
    const failures: string[] = [];
    const turned = turnBetween(from.azimuth, to.azimuth);
    if (!(Math.abs(Math.abs(turned) - Math.abs(DRAG_PX) * TURN) <= 1e-6)) failures.push(`the secondary drag turns the hub's camera ${turned.toFixed(6)}°, not ${Math.abs(DRAG_PX) * TURN}°: from ${cameraText(from)} to ${cameraText(to)}`);
    if (!(dist(from.target, to.target) <= 1e-9)) failures.push(`the secondary drag moves the target from ${fmt(from.target)} to ${fmt(to.target)}: it pans`);
    const before = drawnAt(ran, layer, PRESS_MS - 500);
    const after = drawnAt(ran, layer, up!.atMs + SHOWN_AFTER_MS);
    if (before === undefined || after === undefined) failures.push(`a frame before the drag and one ${SHOWN_AFTER_MS} ms after it give the pose they drew: ${slotCameraText(ran, layer)}`);
    else {
      const drawn = turnBetween(before.camera.azimuth, after.camera.azimuth);
      if (!(Math.abs(turnBetween(to.azimuth, after.camera.azimuth)) <= 1e-6 && Math.abs(drawn) > 1)) failures.push(`the drawn view turns ${drawn.toFixed(6)}°: before the drag ${cameraText(before.camera)}, after it ${cameraText(after.camera)}, where the hub's camera is at azimuth ${to.azimuth}°`);
    }
    none(failures, 'AC4 a secondary drag with drag: pan turns the view');
  }, TIMEOUT);
});
