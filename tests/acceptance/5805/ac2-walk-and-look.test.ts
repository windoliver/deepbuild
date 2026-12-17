import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, appDriven, arr, cameraIn, cameraText, cleanUpAfterTheFile, criterion, dist, drawnAt, eventOf, fmt, hubShowing, inputsSent, isObject, keyOf, look, none, obj,
  onAReferenceMac, onAScreenThatDraws, onTheCanvas, press, release, sameCamera, sentText, shownToTheApp, slotCameraText, stopHub, turnBetween, underTheGpuLease, useApp,
  type Report, type Sent, type Timed,
} from './helpers.ts';
import { RECT, SIZE, WALK, house } from './fixtures.ts';

const CRITERION = 'In the real app, W held on a `move: walk` piece with focus walks the eye at 1.4 m/s, and a press locks the pointer, with mouse look turning the view until Esc';
const AC = criterion(2, CRITERION);

const app = useApp();
cleanUpAfterTheFile();

const CLICK_MS = 1_000;
const W_DOWN_MS = 2_000;
const W_UP_MS = 4_000;
const LOOK_MS = 4_600;
const ESC_MS = 5_200;
const LOOK_AGAIN_MS = 5_800;
const RUN_MS = 7_000;
const LOOK_PX = 40;
const LOOKS = 5;
const SPEED_WITHIN = 0.03;
const MID_WITHIN = 0.1;

const looks = (fromMs: number): Timed[] => Array.from({ length: LOOKS }, (_, k) => look(fromMs + 30 * k, [LOOK_PX, 0]));
const inputs: Timed[] = [
  press(CLICK_MS, [240, 180]), release(CLICK_MS + 30, [240, 180]),
  keyOf(W_DOWN_MS, 'KeyW', 'down'), keyOf(W_UP_MS, 'KeyW', 'up'),
  ...looks(LOOK_MS),
  keyOf(ESC_MS, 'Escape', 'down'), keyOf(ESC_MS + 30, 'Escape', 'up'),
  ...looks(LOOK_AGAIN_MS),
];

const keySent = (report: Report, code: string, phase: string): Sent | undefined => inputsSent(report).find((s) => eventOf(s)['type'] === 'key' && eventOf(s)['code'] === code && eventOf(s)['phase'] === phase);

describe(`${AC} walk and mouse look in the real app`, () => {
  it(`${AC} W held 2 s in a walked room the app has focus on walks the eye at 1.4 m/s, a press locks the pointer, and mouse look turns the drawn view until Esc`, async (ctx) => {
    await onAReferenceMac(ctx);
    const bin = app();
    await onAScreenThatDraws(ctx, bin);
    const f = house(2);
    const { ran, layer, lock } = await underTheGpuLease(ctx, async () => {
      const hub = await hubShowing(f.id, RECT);
      const shown = await shownToTheApp(hub, f.id, f.document);
      const report = await appDriven(ctx, bin, { hub, window: SIZE, runMs: RUN_MS, shown, inputs });
      const held = await onTheCanvas(hub, { call: 'pointer_lock' });
      await stopHub(hub);
      return { ran: report, layer: shown.layer, lock: held };
    });
    const wDown = keySent(ran, 'KeyW', 'down');
    const wUp = keySent(ran, 'KeyW', 'up');
    expect(wDown !== undefined && wUp !== undefined, `the app sends the hub W's key down and key up; it sent ${sentText(ran)}`).toBe(true);
    const from = cameraIn(wDown!.reply, 'the hub\'s reply to W down');
    const to = cameraIn(wUp!.reply, 'the hub\'s reply to W up');
    const held = (wUp!.atMs - wDown!.atMs) / 1000;
    const speed = dist(from.position, to.position) / held;
    const failures: string[] = [];
    if (!(Math.abs(speed - WALK.speed) <= SPEED_WITHIN)) failures.push(`W held ${held.toFixed(3)} s walks the eye ${dist(from.position, to.position).toFixed(4)} m, from ${fmt(from.position)} to ${fmt(to.position)}: ${speed.toFixed(4)} m/s, not ${WALK.speed} m/s`);
    const mid = drawnAt(ran, layer, wDown!.atMs + 1000);
    if (mid === undefined) failures.push(`no frame 1 s into the walk gives the pose it drew: ${slotCameraText(ran, layer)}`);
    else {
      const due = (WALK.speed * (mid.frame.atMs - wDown!.atMs)) / 1000;
      const walked = dist(from.position, mid.camera.position);
      if (!(Math.abs(walked - due) <= MID_WITHIN)) failures.push(`${Math.round(mid.frame.atMs - wDown!.atMs)} ms into the walk the app draws the eye ${walked.toFixed(3)} m from where W went down, not ${due.toFixed(3)} m: the drawn view does not walk while W is held`);
      if (!(Math.abs(mid.camera.position[1] - WALK.eye) <= 1e-6)) failures.push(`the drawn eye is ${mid.camera.position[1]} m above the floor, not ${WALK.eye} m`);
    }
    const stopped = drawnAt(ran, layer, wUp!.atMs + 300);
    if (stopped === undefined) failures.push(`no frame after W up gives the pose it drew: ${slotCameraText(ran, layer)}`);
    else {
      const off = sameCamera(stopped.camera, to).filter((o) => o.startsWith('position'));
      if (off.length > 0) failures.push(`300 ms after W up the app draws the eye elsewhere than the hub's reply to W up: ${off.join('; ')}`);
    }
    none(failures, 'AC2 W held walks the eye at 1.4 m/s in the drawn view');

    const motions = inputsSent(ran).filter((s) => eventOf(s)['type'] === 'motion');
    expect(motions.length, `the app sends the hub the relative motion of a locked pointer ({type: "motion", delta}); it sent ${sentText(ran)}`).toBeGreaterThan(0);
    const transcript = arr(obj(lock, 'the hub\'s pointer_lock')['transcript'], 'the pointer lock\'s transcript').filter(isObject);
    const escape = transcript.findIndex((e) => e['event'] === 'release' && e['cause'] === 'esc');
    const lookFailures: string[] = [];
    if (!(escape > 0)) lookFailures.push(`the hub's pointer lock was not taken by the press and ended by Esc: its transcript is ${JSON.stringify(transcript)}`);
    if (isObject(lock['held'])) lookFailures.push(`the pointer is still locked after Esc: ${JSON.stringify(lock['held'])}`);
    const before = drawnAt(ran, layer, LOOK_MS - 300);
    const looked = drawnAt(ran, layer, ESC_MS - 150);
    const after = drawnAt(ran, layer, RUN_MS - 400);
    if (before === undefined || looked === undefined || after === undefined) lookFailures.push(`a frame before the look, after it and after Esc gives the pose it drew: ${slotCameraText(ran, layer)}`);
    else {
      const turned = turnBetween(before.camera.azimuth, looked.camera.azimuth);
      if (!(Math.abs(turned) > 5)) lookFailures.push(`${LOOKS} looks of ${LOOK_PX} px while locked turn the drawn view ${turned.toFixed(6)}°: from ${cameraText(before.camera)} to ${cameraText(looked.camera)}`);
      const since = turnBetween(looked.camera.azimuth, after.camera.azimuth);
      if (!(Math.abs(since) <= 1e-6)) lookFailures.push(`after Esc the same looks turn the drawn view ${since.toFixed(6)}° more: from ${cameraText(looked.camera)} to ${cameraText(after.camera)}`);
    }
    none(lookFailures, 'AC2 a press locks the pointer and mouse look turns the drawn view until Esc');
  }, TIMEOUT);
});
