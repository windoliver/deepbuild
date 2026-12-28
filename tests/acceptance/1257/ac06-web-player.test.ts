import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PERIOD, Script, TIMEOUT, at, atSeconds, criterion, dist, fmt, followingOf, frameName, framesBetween, framesOf, none, obj, play, poseOf, presented, requireMac, runShow, scenario, secondsOf, show, str,
  useBrowsers, useShow, useTemp,
} from './helpers.ts';
import { circling } from './fixtures.ts';

const CRITERION = "In the web player, driven in headless Chrome on WebGPU, the same session gives the same camera poses as the app within 1e-5 m";
const AC = criterion(6, CRITERION);

const bin = useShow();
const temp = useTemp();
const browsers = useBrowsers();
const FOLLOW_AT = atSeconds(1);
const END_AT = atSeconds(4);
const BOUND = 1e-5;

describe(`${AC} the follow in the web player against the app`, () => {
  it(`${AC} the player's host calls follow('truck', 'mid') at 1 s and, frame by frame to 4 s, probe() gives the app's camera poses within 1e-5 m, naming the frame`, async () => {
    requireMac('the web player run');
    const f = circling(9, { span: '6s' });
    const bundle = join(temp(), 'bundle');
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.follow('mid', FOLLOW_AT);
    const held = s.scope(FOLLOW_AT + atSeconds(0.5));
    const read = s.presented(END_AT + atSeconds(0.1));
    const exported = s.exportWeb(f.id, bundle, END_AT + atSeconds(0.2));
    const r = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), 'AC6 the app: the truck followed at mid from 1 s');
    presented(r[shown], 'the circling truck');
    expect(followingOf(r[held], 'AC6 the app 0.5 s into the follow'), 'state.following holds the truck at mid in the app').toEqual({ entity: 'truck', distance: 'mid' });
    expect(at(r[exported], 'outcome'), `AC6 the web bundle is exported: ${show(r[exported], 800)}`).toBe('exported');
    const app = framesBetween(framesOf(r[read], 'AC6 the app\'s frames'), FOLLOW_AT + PERIOD, END_AT);
    expect(app.length, 'AC6 the app presents the 3 s of the follow').toBeGreaterThan(170);

    const { tab } = browsers(await play(bundle, f.size));
    const ready = await tab.ready();
    expect(ready.gpu, 'AC6 headless Chrome offers a WebGPU adapter').toBe('');
    expect(ready.ready, 'AC6 the player is ready').toBe(true);
    const first = obj(await tab.probe(), 'AC6 probe()');
    expect(str(first['backend'], 'AC6 probe().backend'), 'AC6 the player draws on WebGPU').toMatch(/webgpu/i);
    expect(await tab.hasMembers(['follow', 'probe']), 'AC6 the player offers its host follow(id, distance)').toEqual([]);
    const seen = await tab.posesAt('truck', 'mid', secondsOf(FOLLOW_AT), app.map((x) => secondsOf(x.t)));

    const failures: string[] = [];
    app.forEach((fr, k) => {
      const p = poseOf(at(seen[k], 'probe', 'camera'), `AC6 the player at ${frameName(fr)}: probe().camera`);
      const dp = dist(p.position, fr.pose.position);
      const dt = dist(p.target, fr.pose.target);
      if (!(dp <= BOUND && dt <= BOUND)) failures.push(`${frameName(fr)}: the player's camera is at ${fmt(p.position)} looking at ${fmt(p.target)}, the app's at ${fmt(fr.pose.position)} looking at ${fmt(fr.pose.target)} (${dp.toExponential(2)} m, ${dt.toExponential(2)} m apart)`);
    });
    none(failures, 'AC6 the player\'s camera poses against the app\'s within 1e-5 m');
  }, TIMEOUT);
});
