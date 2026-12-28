import { describe, expect, it } from 'vitest';
import { PERIOD, Script, TIMEOUT, arr, atSeconds, boxDistance, criterion, dist, followingOf, frameName, framesBetween, framesOf, gaps, none, num, obj, presented, runShow, scenario, secondsOf, show, str, useShow, useTemp } from './helpers.ts';
import { CLEAR, DECK, DISTANCE, GROUND, UNDER_BRIDGE_AT, circling, truckBox } from './fixtures.ts';

const CRITERION = "Its route passing under a fixture bridge 6 m above the road: the camera's distance to every mesh's bounds stays above 0.25 m in every frame, read by the camera-paths check; a planted follow without clearance fails, naming the first frame inside";
const AC = criterion(2, CRITERION);

const bin = useShow();
const temp = useTemp();
const FOLLOW_AT = atSeconds(0.5);
const END_AT = atSeconds(12);

describe(`${AC} the followed truck passing under a bridge 6 m above the road`, () => {
  it(`${AC} the camera-paths check reads every followed frame and every one keeps the camera more than 0.25 m from every mesh's bounds, naming the first frame inside`, () => {
    const f = circling(2, { bridge: true });
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.follow('mid', FOLLOW_AT);
    const held = s.scope(atSeconds(UNDER_BRIDGE_AT));
    const read = s.presented(END_AT + atSeconds(0.1));
    const paths = s.paths(END_AT + atSeconds(0.2));
    const r = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), 'AC2 the truck followed under the bridge');
    presented(r[shown], 'the truck circling under the bridge');
    expect(followingOf(r[held], 'AC2 with the truck under the bridge'), 'state.following still holds the truck under the bridge').toEqual({ entity: 'truck', distance: 'mid' });
    const frames = framesBetween(framesOf(r[read], 'AC2 the presented frames'), FOLLOW_AT + PERIOD, END_AT);
    const failures = gaps(frames, FOLLOW_AT + PERIOD, END_AT, 'AC2');

    const rows = arr(r[paths]!['paths'], `AC2 camera_paths: paths (${show(r[paths], 600)})`).map((x, i) => {
      const o = obj(x, `AC2 camera_paths: paths[${i}]`);
      return { vsync: num(o['vsync'], `paths[${i}].vsync`), t: num(o['t'], `paths[${i}].t`), measure: str(o['measure'], `paths[${i}].measure`), item: str(o['item'], `paths[${i}].item`), value: num(o['value'], `paths[${i}].value`) };
    }).filter((p) => p.measure === 'clearance');
    const byVsync = new Map(rows.map((p) => [p.vsync, p]));
    const inside: string[] = [];
    let movedIn = 0;
    for (const fr of frames) {
      const row = byVsync.get(fr.vsync);
      if (!row) { failures.push(`${frameName(fr)}: the camera-paths check holds no clearance reading for this followed frame`); continue; }
      if (!(row.value > CLEAR)) inside.push(`${frameName(fr)}: the camera-paths check reads ${row.value.toFixed(4)} m to ${row.item}, not above ${CLEAR} m`);
      const boxes = [DECK, GROUND, truckBox(secondsOf(fr.t))];
      const nearest = boxes.map((b) => ({ item: b.item, d: boxDistance(fr.pose.position, b) })).sort((a, b) => a.d - b.d)[0]!;
      if (!(nearest.d > CLEAR)) inside.push(`${frameName(fr)}: the camera at (${fr.pose.position.map((v) => v.toFixed(3)).join(', ')}) is ${nearest.d.toFixed(4)} m from ${nearest.item}'s bounds, not above ${CLEAR} m`);
      if (dist(fr.pose.position, fr.pose.target) < DISTANCE.mid - 0.1) movedIn++;
    }
    none(failures, 'AC2 the followed frames and their camera-paths readings');
    none(inside.length ? [`the first frame inside: ${inside[0]}`, ...inside.slice(1)] : [], 'AC2 the camera stays above 0.25 m from every mesh\'s bounds');
    expect(movedIn, 'AC2 the camera moves in along its view line under the bridge in some frame, so the fixture reaches the clearance').toBeGreaterThan(0);
  }, TIMEOUT);
});
