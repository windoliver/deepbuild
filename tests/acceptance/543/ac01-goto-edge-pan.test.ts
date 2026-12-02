import { describe, expect, it } from 'vitest';
import {
  DOC, STEP, Script, TIMEOUT, appendedOf, arr, atSeconds, atStep, cameraOf, criterion, fmt, isObject, logicOf, named, near, none, numbersAt, obj, prebuild, presented, pt,
  runShow, scenario, show, str, trackOf, useTemp, type Camera, type JsonObject,
} from './helpers.ts';
import { BASE_AFTER, BASE_BEFORE, BASE_MOVES_AT, MAP_PAGE, MAP_START, MAP_VIEW_WIDTH, gotoPoint, mapDoc, mapToPanel, miniCellOnPage } from './fixtures.ts';

const CRITERION = "On a 2D map whose minimap point control drives camera.goto with map {origin [0, 0], cell 2}, a click on minimap cell (10, 20) eases the camera's target to (21, 41) over 0.4 s, and a key bound to camera.goto with the array base.pos moves it to the point that array holds; with user.pan.edge {margin 8, rate 0.5}, the pointer resting at the right edge for 2.0 s pans the target right by one view width and stops at the pan bounds; neither adds an entry to the input track or changes the golden or the document's hash; with reduced motion the jump cuts; and a planted goto written to the input track changes the track's hash and fails, naming the entry";
const AC = criterion(1, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const CELL: [number, number] = [10, 20];
const WANT: [number, number] = [21, 41];
const EASE = 0.4;
const CLICK_AT = atSeconds(2);
const CLICK_PX = mapToPanel(miniCellOnPage(CELL));
const RIGHT_EDGE: [number, number] = [476, 120];
const REST = 2.0;
const GOLDEN_T = atSeconds(1);
const D = DOC(1);
const SURFACE = 'eases a camera.goto and pans at the edge in the app (README: The surface under test)';

const targetAt = (r: JsonObject[], i: number, what: string): Camera => cameraOf(r[i]!, what);
function startFailures(cam: Camera): string[] {
  return near(cam.target, MAP_START) && Math.abs(cam.viewWidth - MAP_VIEW_WIDTH) < 1e-9 ? [] : [`before any input the camera's target is ${pt(cam.target.slice(0, 2))} at view width ${fmt(cam.viewWidth)}, want the fixture's ${pt(MAP_START)} at ${MAP_VIEW_WIDTH}`];
}
function between(a: number, b: number, x: number): boolean {
  return (x - a) * (b - x) > 0;
}

describe(`${AC} camera goto and edge pan on a 2D map`, () => {
  it(`${AC} a click on minimap cell (10, 20) eases the camera's target to (21, 41) over 0.4 s`, () => {
    expect(gotoPoint(CELL), 'origin + (cx + 0.5, cy + 0.5) × cell for cell (10, 20) with origin [0, 0] and cell 2').toEqual(WANT);
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, mapDoc(evidence));
    const before = s.scope(atSeconds(1));
    const click = s.click(CLICK_PX, CLICK_AT);
    const during = [0.1, 0.2, 0.3].map((dt) => s.scope(CLICK_AT + atSeconds(dt)));
    const arrived = s.scope(CLICK_AT + atSeconds(EASE) + 2);
    const later = s.scope(CLICK_AT + atSeconds(1));
    const r = runShow(scenario(evidence, [{ doc: D }], s.calls), 'the map with a click on minimap cell (10, 20)', SURFACE);
    presented(r[shown]!, 'the 2D map');
    const start = targetAt(r, before, 'the scope before the click');
    const failures = startFailures(start);
    expect(r[click]!['code'], `the click on the minimap is taken: ${show(r[click], 600)}`).toBeUndefined();
    let last = 0;
    during.forEach((i, n) => {
      const dt = [0.1, 0.2, 0.3][n]!;
      const cam = targetAt(r, i, `the scope ${dt} s after the click`);
      const travelled = Math.hypot(cam.target[0]! - MAP_START[0], cam.target[1]! - MAP_START[1]);
      if (!between(MAP_START[0], WANT[0], cam.target[0]!) || !between(MAP_START[1], WANT[1], cam.target[1]!)) failures.push(`${dt} s after the click on minimap cell (10, 20) the camera's target is ${pt(cam.target.slice(0, 2))}, want a point strictly between ${pt(MAP_START)} and ${pt(WANT)}: the move is eased over ${EASE} s`);
      else if (travelled <= last) failures.push(`${dt} s after the click the target ${pt(cam.target.slice(0, 2))} is no nearer ${pt(WANT)} than a tenth of a second before`);
      last = travelled;
      if (Math.abs(cam.viewWidth - MAP_VIEW_WIDTH) > 1e-9) failures.push(`${dt} s after the click the view width is ${fmt(cam.viewWidth)}, want ${MAP_VIEW_WIDTH}: a goto keeps the camera's distance`);
    });
    for (const [i, when] of [[arrived, `${EASE} s`], [later, '1 s']] as const) {
      const cam = targetAt(r, i, `the scope ${when} after the click`);
      if (!near(cam.target, WANT)) failures.push(`${when} after the click on minimap cell (10, 20) the camera's target is ${pt(cam.target.slice(0, 2))}, want ${pt(WANT)}`);
    }
    none(failures, 'the minimap click\'s goto');
  }, TIMEOUT);

  it(`${AC} a key bound to camera.goto with the array base.pos moves the target to the point that array holds`, () => {
    const evidence = temp();
    const s = new Script();
    const pressAt = atStep(180);
    const shown = s.present(D, mapDoc(evidence, { base: true }));
    const before = s.scope(atStep(170));
    const key = s.key('KeyH', 'h', pressAt);
    const arrived = s.scope(pressAt + atSeconds(EASE) + 2);
    const later = s.scope(pressAt + atSeconds(1));
    const logic = s.logic(D, 200);
    const r = runShow(scenario(evidence, [{ doc: D }], s.calls), 'the map with the key bound to camera.goto with base.pos', SURFACE);
    presented(r[shown]!, 'the 2D map whose goto names the array base.pos');
    const steps = logicOf(r[logic]!, 'the logic run');
    expect([numbersAt(steps, BASE_MOVES_AT - 1, 'base.pos'), numbersAt(steps, 180, 'base.pos')], `the fixture's logic holds base.pos ${pt(BASE_BEFORE)} through step ${BASE_MOVES_AT - 1} and ${pt(BASE_AFTER)} from step ${BASE_MOVES_AT}`).toEqual([BASE_BEFORE, BASE_AFTER]);
    const failures = startFailures(targetAt(r, before, 'the scope before the key'));
    expect(r[key]!['code'], `the key is taken: ${show(r[key], 600)}`).toBeUndefined();
    for (const [i, when] of [[arrived, `${EASE} s`], [later, '1 s']] as const) {
      const cam = targetAt(r, i, `the scope ${when} after the key`);
      if (near(cam.target, BASE_BEFORE)) failures.push(`${when} after the key at step 180 the camera's target is ${pt(BASE_BEFORE)}, the point base.pos held before step ${BASE_MOVES_AT}; want ${pt(BASE_AFTER)}, the point it holds now`);
      else if (!near(cam.target, BASE_AFTER)) failures.push(`${when} after the key at step 180 the camera's target is ${pt(cam.target.slice(0, 2))}, want ${pt(BASE_AFTER)}, the point base.pos holds`);
    }
    none(failures, 'the key\'s goto to base.pos');
  }, TIMEOUT);

  it(`${AC} with user.pan.edge {margin 8, rate 0.5}, the pointer resting at the right edge for 2.0 s pans the target right by one view width and stops at the pan bounds, and never without focus or with a button held`, () => {
    const evidence = temp();
    const s = new Script();
    const t0 = atSeconds(2);
    const shown = s.present(D, mapDoc(evidence));
    const windows = s.call({ call: 'windows' }, atSeconds(1));
    const before = s.scope(atSeconds(1.5));
    s.input({ type: 'move', pos: RIGHT_EDGE }, t0);
    const half = s.scope(t0 + atSeconds(REST / 2));
    const rested = s.scope(t0 + atSeconds(REST));
    const late = [6, 10].map((dt) => s.scope(t0 + atSeconds(dt)));
    const r = runShow(scenario(evidence, [{ doc: D }], s.calls), 'the map with the pointer resting at the right edge', SURFACE);
    presented(r[shown]!, 'the 2D map');
    const failures = startFailures(targetAt(r, before, 'the scope before the pointer rests'));
    const want = (dt: number): [number, number] => [MAP_START[0] + 0.5 * MAP_VIEW_WIDTH * dt, MAP_START[1]];
    for (const [i, dt] of [[half, REST / 2], [rested, REST]] as const) {
      const cam = targetAt(r, i, `the scope after ${dt} s at the right edge`);
      if (!near(cam.target, want(dt))) failures.push(`after the pointer rests ${dt} s at the right edge the camera's target is ${pt(cam.target.slice(0, 2))}, want ${pt(want(dt))}: ${dt === REST ? 'one view width' : 'half a view width'} (${fmt(0.5 * MAP_VIEW_WIDTH * dt)} u) to the right`);
    }
    late.forEach((i, n) => {
      const dt = [6, 10][n]!;
      const cam = targetAt(r, i, `the scope after ${dt} s at the right edge`);
      if (!near(cam.target, [MAP_PAGE[0], MAP_START[1]])) failures.push(`after ${dt} s at the right edge the camera's target is ${pt(cam.target.slice(0, 2))}, want ${pt([MAP_PAGE[0], MAP_START[1]])}: the pan stops at the pan bounds, the content's right edge (an unbounded pan would be at x ${fmt(want(dt)[0])})`);
    });
    none(failures, 'the edge pan with the window focused and no button held');

    const main = arr(r[windows]!['windows'], 'windows').filter(isObject).map((w) => str(w['window'], 'a window\'s ID'))[0];
    expect(main, `the app has a main window: ${show(r[windows], 600)}`).toBeDefined();
    const never: string[] = [];
    const stops: [string, (q: Script) => void, (q: Script) => void][] = [
      ['with the window inactive', (q) => { q.call({ call: 'activate', window: null }, atSeconds(1)); q.input({ type: 'move', pos: RIGHT_EDGE }, t0); }, (q) => { q.call({ call: 'activate', window: main! }, atSeconds(5)); }],
      ['with a button held', (q) => { q.input({ type: 'down', pos: RIGHT_EDGE, button: 'middle' }, t0); }, (q) => { q.input({ type: 'up', pos: RIGHT_EDGE, button: 'middle' }, atSeconds(5)); }],
    ];
    for (const [what, stop, resume] of stops) {
      const q = new Script();
      q.present(D, mapDoc(evidence));
      stop(q);
      const stopped = q.scope(t0 + atSeconds(REST));
      resume(q);
      q.input({ type: 'move', pos: RIGHT_EDGE }, q.now + 1);
      const resumed = q.now;
      const free = q.scope(resumed + atSeconds(REST));
      const r2 = runShow(scenario(evidence, [{ doc: D }], q.calls), `the map with the pointer at the right edge ${what}`, SURFACE);
      const [at, after] = [targetAt(r2, stopped, `the scope ${what}`).target, targetAt(r2, free, 'the scope after it ends').target];
      if (!near(at, MAP_START)) never.push(`${what} the pointer at the right edge for ${REST} s moves the target to ${pt(at.slice(0, 2))}; it never pans ${what === 'with a button held' ? 'while a button is held' : 'while the window lacks focus'}`);
      if (!near(after, want(REST))) never.push(`once that ends and the pointer rests at the right edge again, ${REST} s leave the target at ${pt(after.slice(0, 2))}, want ${pt(want(REST))}`);
    }
    none(never, 'the edge pan without focus and with a button held');
  }, TIMEOUT);

  it(`${AC} neither the jump nor the edge pan adds an entry to the input track or changes the golden or the document's hash`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, mapDoc(evidence, { base: true }));
    const marked = s.input({ type: 'control', control: 'mark', value: true }, atSeconds(1));
    const track0 = s.track(D);
    const read0 = s.call({ call: 'read', doc: D });
    const golden0 = s.call({ call: 'eval', doc: D, t: GOLDEN_T, pixels: true });
    const click = s.click(CLICK_PX, CLICK_AT);
    const jumped = s.scope(CLICK_AT + atSeconds(1));
    const key = s.key('KeyH', 'h', atSeconds(4));
    const homed = s.scope(atSeconds(5));
    const rest = s.input({ type: 'move', pos: RIGHT_EDGE }, atSeconds(6));
    const panned = s.scope(atSeconds(6 + REST));
    const track1 = s.track(D);
    const read1 = s.call({ call: 'read', doc: D });
    const revisions = s.call({ call: 'revisions', doc: D });
    const golden1 = s.call({ call: 'eval', doc: D, t: GOLDEN_T, pixels: true });
    const r = runShow(scenario(evidence, [{ doc: D }], s.calls), 'the map with a jump by click, a jump by key and an edge pan', SURFACE);
    presented(r[shown]!, 'the 2D map');
    expect(appendedOf(r[marked]!, 'the document-class toggle').length, 'the fixture\'s document-class toggle writes its one entry, so the track has a hash to keep').toBe(1);

    const moved: string[] = [];
    if (!near(targetAt(r, jumped, 'the scope after the click').target, WANT)) moved.push(`the click left the target at ${pt(targetAt(r, jumped, 'the scope').target.slice(0, 2))}, want ${pt(WANT)}`);
    if (!near(targetAt(r, homed, 'the scope after the key').target, BASE_AFTER)) moved.push(`the key left the target at ${pt(targetAt(r, homed, 'the scope').target.slice(0, 2))}, want ${pt(BASE_AFTER)}`);
    if (!(targetAt(r, panned, 'the scope after the rest').target[0]! > BASE_AFTER[0] + 1)) moved.push(`${REST} s at the right edge left the target at ${pt(targetAt(r, panned, 'the scope').target.slice(0, 2))}, want it panned right of ${pt(BASE_AFTER)}`);
    none(moved, 'the jump and the edge pan move the camera, so what follows is about a camera that moved');

    const failures: string[] = [];
    for (const [i, what] of [[click, 'the press on minimap cell (10, 20)'], [click + 1, 'its release'], [key, 'the key bound to camera.goto'], [rest, 'the pointer resting at the right edge']] as const) {
      for (const e of appendedOf(r[i]!, what)) failures.push(`${what} appends ${named(e)} to the input track; a jump or an edge pan adds none`);
    }
    const [held0, held1] = [trackOf(r[track0]!, 'the track before'), trackOf(r[track1]!, 'the track after')];
    for (const e of held1.entries.slice(held0.entries.length)) failures.push(`the input track gained ${named(e)} over the jump and the edge pan`);
    if (held1.hash !== held0.hash) failures.push(`the input track's hash changed from ${held0.hash} to ${held1.hash}`);
    const hash = (i: number): string => str(obj(r[i]!, 'read')['hash'], 'read: hash');
    if (hash(read1) !== hash(read0)) failures.push(`the document's hash changed from ${hash(read0)} to ${hash(read1)}`);
    const revs = Array.isArray(r[revisions]!['revisions']) ? r[revisions]!['revisions'] : [];
    if (revs.length !== 1) failures.push(`the document has ${revs.length} revisions after the jump and the pan, not the one presented`);
    const frame = (i: number): string | null => {
      const snaps = r[i]!['snapshots'];
      return Array.isArray(snaps) && isObject(snaps[0]) ? String(snaps[0]['sha256'] ?? '') : null;
    };
    if (!frame(golden0)) failures.push(`eval at 1 s gives no frame for the golden: ${show(r[golden0], 600)}`);
    else if (frame(golden1) !== frame(golden0)) failures.push(`the golden's frame at 1 s changed from ${frame(golden0)} to ${frame(golden1)}`);
    none(failures, 'the input track, the golden and the document\'s hash over the jump and the edge pan');
  }, TIMEOUT);

  it(`${AC} with reduced motion the jump cuts`, () => {
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, mapDoc(evidence));
    const before = s.scope(atSeconds(1));
    s.click(CLICK_PX, CLICK_AT);
    const next = s.scope(CLICK_AT + STEP);
    const r = runShow(scenario(evidence, [{ doc: D }], s.calls, { reducedMotion: true }), 'the map under reduced motion with a click on minimap cell (10, 20)', `${SURFACE} and takes the scenario's reduced_motion`);
    presented(r[shown]!, 'the 2D map');
    const failures = startFailures(targetAt(r, before, 'the scope before the click'));
    const cam = targetAt(r, next, 'the scope one step after the click');
    if (!near(cam.target, WANT)) failures.push(`with reduced motion, one 60 Hz step after the click on minimap cell (10, 20) the camera's target is ${pt(cam.target.slice(0, 2))}, want ${pt(WANT)}: the jump cuts`);
    none(failures, 'the jump under reduced motion');
  }, TIMEOUT);
});
