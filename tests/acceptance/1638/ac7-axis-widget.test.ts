import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Script, TIMEOUT, VIEW, arr, at, atSeconds, cameraOf, criterion, decodePng, dist, fmt, none, num, obj, poseText, presented, runShow, scenario, show, stateOf, stored, str, turnBetween, useShow, useTemp, type Image, type JsonObject, type Pose, type V2 } from './helpers.ts';
import { ORBIT, PLAIN_SKY, turntable } from './fixtures.ts';

const CRITERION = "The widget's +X marker, clicked or reached by Tab and Enter, eases the camera to azimuth 90°, elevation 0° over 0.4 s at the same distance; each marker is announced by its axis; the widget never draws in exports, goldens or render-back";
const AC = criterion(7, CRITERION);

const bin = useShow();
const temp = useTemp();
const AXES = ['+x', '-x', '+y', '-y', '+z', '-z'] as const;
const NAMED: Record<(typeof AXES)[number], RegExp> = {
  '+x': /(\+|\bplus\s+|\bpositive\s+)x\b/i,
  '-x': /(-|−|\bminus\s+|\bnegative\s+)x\b/i,
  '+y': /(\+|\bplus\s+|\bpositive\s+)y\b/i,
  '-y': /(-|−|\bminus\s+|\bnegative\s+)y\b/i,
  '+z': /(\+|\bplus\s+|\bpositive\s+)z\b/i,
  '-z': /(-|−|\bminus\s+|\bnegative\s+)z\b/i,
};
const EASE = 0.4;
const DURING = [0.1, 0.2, 0.3];
const AFTER = [EASE, 1];
const TABS = 12;
const PAD = 12;
const LEVELS = 2;

interface Marker { axis: string; pos: V2 }
function markersOf(reply: JsonObject | undefined, what: string): Marker[] {
  const axes = obj(stateOf(reply, what)['axes'], `${what}: state.axes, the axis widget (README: The surface under test)`);
  return arr(axes['markers'], `${what}: state.axes.markers`).map((m, k) => {
    const pos = arr(at(m, 'pos'), `${what}: state.axes.markers[${k}].pos`);
    return { axis: str(at(m, 'axis'), `${what}: state.axes.markers[${k}].axis`), pos: [num(pos[0], `${what}: pos x`), num(pos[1], `${what}: pos y`)] };
  });
}

function eased(start: Pose, during: Pose[], after: Pose[]): string[] {
  const failures: string[] = [];
  const far = turnBetween(start.azimuth, 90);
  let azimuth = 0;
  let elevation = start.elevation;
  during.forEach((p, k) => {
    const turned = turnBetween(start.azimuth, p.azimuth);
    const label = `${DURING[k]} s into the ease`;
    if (!(Math.sign(turned) === Math.sign(far) && Math.abs(turned) > Math.abs(azimuth) && Math.abs(turned) < Math.abs(far))) failures.push(`${label} the azimuth is ${p.azimuth}°, not on its way from ${start.azimuth}° to 90° past ${start.azimuth + azimuth}°: ${poseText(p)}`);
    if (!(p.elevation < elevation && p.elevation > 0)) failures.push(`${label} the elevation is ${p.elevation}°, not on its way from ${start.elevation}° to 0° below ${elevation}°`);
    azimuth = turned;
    elevation = p.elevation;
  });
  after.forEach((p, k) => {
    const label = `${AFTER[k]} s after the marker was taken`;
    if (!(Math.abs(turnBetween(90, p.azimuth)) <= 1e-6)) failures.push(`${label} the azimuth is ${p.azimuth}°, want 90° within 1e-6°`);
    if (!(Math.abs(p.elevation) <= 1e-6)) failures.push(`${label} the elevation is ${p.elevation}°, want 0° within 1e-6°`);
  });
  [...during, ...after].forEach((p) => {
    const d = dist(p.position, p.target);
    if (!(Math.abs(d - ORBIT.distance) <= 1e-9)) failures.push(`during the ease the distance is ${d} m, not the 8 m it started at`);
    if (JSON.stringify(p.target) !== JSON.stringify(start.target)) failures.push(`during the ease the target moves to ${fmt(p.target)}`);
  });
  return failures;
}

function easeReads(s: Script, from: number): { during: number[]; after: number[] } {
  return { during: DURING.map((t) => s.scope(from + atSeconds(t) + 2)), after: AFTER.map((t) => s.scope(from + atSeconds(t) + 2)) };
}

type Region = [number, number, number, number];
function regionOf(markers: Marker[]): Region {
  const xs = markers.map((m) => m.pos[0]);
  const ys = markers.map((m) => m.pos[1]);
  return [Math.max(0, Math.min(...xs) - PAD), Math.max(0, Math.min(...ys) - PAD), Math.min(VIEW[0], Math.max(...xs) + PAD), Math.min(VIEW[1], Math.max(...ys) + PAD)];
}
function spread(img: Image, r: Region): number {
  const k = img.width / VIEW[0];
  const [x0, y0, x1, y1] = r.map((v) => Math.round(v * k)) as Region;
  const first = ((y0 * img.width) + x0) * 4;
  let most = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(img.rgba[(y * img.width + x) * 4 + c]! - img.rgba[first + c]!));
  return most;
}

describe(`${AC} the axis widget`, () => {
  it(`${AC} the +X marker clicked eases the camera to azimuth 90°, elevation 0° over 0.4 s at the same distance, and the widget draws in the live view but never in an export, a golden or render-back`, () => {
    const f = turntable(1, {}, { sky: PLAIN_SKY, bare: true });
    const ev = temp();
    const frames = join(temp(), 'frames');
    const a = new Script();
    const shownA = a.present(f.id, f.document);
    const read = a.scope(atSeconds(0.5));
    const live = a.view(atSeconds(1));
    const golden = a.golden(f.id, 0, atSeconds(1.1));
    const back = a.renderBack(f.id, 0, atSeconds(1.2));
    a.exportFrames(f.id, frames, atSeconds(1.3));
    const ra = runShow(bin(), scenario(ev, f.id, a.calls), 'AC7 the widget read and drawn');
    presented(ra[shownA], 'a crate against a plain sky');
    const markers = markersOf(ra[read], 'AC7 the scope');
    expect(markers.map((m) => m.axis).sort(), 'AC7 the widget has six markers, one per axis').toEqual([...AXES].sort());
    const plusX = markers.find((m) => m.axis === '+x')!;
    const region = regionOf(markers);
    const images: [string, Image][] = [
      ['the live view', decodePng(stored(ev, str(at(ra[live], 'snapshot', 'sha256'), 'AC7 the live view snapshot')), 'the live view')],
      ['the golden at t = 0', decodePng(stored(ev, str(at(arr(at(ra[golden], 'snapshots'), 'AC7 the golden snapshots')[0], 'sha256'), 'AC7 the golden')), 'the golden')],
      ['render-back at t = 0', decodePng(stored(ev, str(at(arr(at(ra[back], 'snapshots'), `AC7 render-back snapshots (${show(ra[back], 300)})`)[0], 'sha256'), 'AC7 render-back')), 'render-back')],
      ['the export\'s first frame', decodePng(readFileSync(join(frames, '000000.png')), 'the export\'s first frame')],
    ];
    const c = new Script();
    const CLICK = atSeconds(1);
    const shownC = c.present(f.id, f.document);
    const start = c.scope(atSeconds(0.5));
    c.click(plusX.pos, CLICK);
    const reads = easeReads(c, CLICK);
    const rc = runShow(bin(), scenario(temp(), f.id, c.calls), 'AC7 the +X marker clicked');
    presented(rc[shownC], 'a crate against a plain sky');
    const pose = (i: number, k: string) => cameraOf(rc[i], `AC7 ${k}`);
    const failures = eased(pose(start, 'before the click'), reads.during.map((i) => pose(i, 'during')), reads.after.map((i) => pose(i, 'after')));
    const [view, ...rest] = images;
    if (!(spread(view![1], region) > LEVELS)) failures.push(`the live view is a plain sky inside the widget's corner ${fmt(region, 0)}: the widget does not draw there`);
    for (const [name, img] of rest) { const d = spread(img, region); if (d > LEVELS) failures.push(`${name} differs by ${d} levels inside the widget's corner ${fmt(region, 0)} of a plain sky: the widget draws in it`); }
    none(failures, 'AC7 the +X marker clicked, and where the widget draws');
  }, TIMEOUT);

  it(`${AC} Tab reaches each of the six markers, each named by its axis, and Enter on +X eases the camera to azimuth 90°, elevation 0° over 0.4 s`, () => {
    const f = turntable(2, {});
    const s = new Script();
    const shown = s.present(f.id, f.document);
    const tabs = Array.from({ length: TABS }, (_, k) => { s.key('Tab', atSeconds(1 + 0.1 * k)); return s.scope(atSeconds(1.05 + 0.1 * k)); });
    const seen = s.see(atSeconds(3));
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC7 Tab through the widget');
    presented(r[shown], 'the crate');
    const focus = tabs.map((i, k) => stateOf(r[i], `AC7 after Tab ${k + 1}`)['focus'] ?? null);
    const tree = arr(at(r[seen], 'tree'), 'AC7 the accessibility tree').map((n) => ({ id: String(at(n, 'id') ?? ''), name: String(at(n, 'name') ?? '') }));
    const failures: string[] = [];
    const byAxis = new Map<string, string>();
    for (const axis of AXES) {
      const named = tree.filter((n) => NAMED[axis].test(n.name) && AXES.filter((a) => NAMED[a].test(n.name)).length === 1);
      if (named.length !== 1) { failures.push(`the accessibility tree has ${named.length} nodes named by the axis ${axis}: ${show(tree, 800)}`); continue; }
      byAxis.set(axis, named[0]!.id);
      if (!focus.includes(named[0]!.id)) failures.push(`${TABS} presses of Tab never reach the ${axis} marker "${named[0]!.name}" (${named[0]!.id}); focus went ${show(focus)}`);
    }
    none(failures, 'AC7 each marker is reached by Tab and named by its axis');
    const tabsToPlusX = focus.indexOf(byAxis.get('+x')!) + 1;
    const e = new Script();
    const shownE = e.present(f.id, f.document);
    const start = e.scope(atSeconds(0.5));
    for (let k = 0; k < tabsToPlusX; k++) e.key('Tab', atSeconds(1 + 0.1 * k));
    const ENTER = atSeconds(3);
    e.key('Enter', ENTER);
    const reads = easeReads(e, ENTER);
    const re = runShow(bin(), scenario(temp(), f.id, e.calls), 'AC7 Tab and Enter on +X');
    presented(re[shownE], 'the crate');
    const pose = (i: number, k: string) => cameraOf(re[i], `AC7 ${k}`);
    none(eased(pose(start, 'before Enter'), reads.during.map((i) => pose(i, 'during')), reads.after.map((i) => pose(i, 'after'))), `AC7 Enter on +X after ${tabsToPlusX} Tabs`);
  }, TIMEOUT);
});
