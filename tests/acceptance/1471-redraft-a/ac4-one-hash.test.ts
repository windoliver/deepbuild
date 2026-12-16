import { describe, expect, it } from 'vitest';
import {
  FLICKS, PACK_AT, PANEL, SESSION, TIMEOUT, expectPresented, heldTrack, prebuildDeepShow, runShow, scenarioAt, show, useTemp,
  type HeldTrack, type JsonObject,
} from './helpers.ts';

prebuildDeepShow();
const temp = useTemp();

const DOC = '01JB1471RA0000000000000001';
const SIZE: [number, number] = [480, 240];
const CENTRE: [number, number] = [240, 120];
const PLACES = ['W', 'E', 'S', 'N', 'NE', 'SE', 'SW', 'NW'];
const POINT = 'wheel.point';
const CHOICE = 'wheel.choice';
const RATES = [30, 60, 120];
const QUARTER_FRAME = FLICKS / 240;

function wheelDocument(): JsonObject {
  return {
    format: 1, id: 'wheel-session', profile: 'figure', title: 'A wheel session', description: 'One ui.radial@1 wheel of 8 options at the centre of the page.',
    size: SIZE, seed: 1471, camera: 'cam', budget: { class: 'figure' }, transport: { span: '4s', frame_rate: [60, 1] },
    requires: { modules: { input: '^1', logic: '^1' } }, packs: [PACK_AT], controls: {},
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [CENTRE[0], CENTRE[1], 0], view_width: SIZE[0] } },
      wheel: { id: 'wheel', kind: 'ui.radial@1', name: 'Wheel', order: 'a1', params: { options: PLACES.map((label) => ({ label })) }, at: { pos: [CENTRE[0], CENTRE[1], 0] } },
    },
  };
}

function atBearing(degrees: number, distance: number): [number, number] {
  const r = (degrees * Math.PI) / 180;
  return [CENTRE[0] + distance * Math.sin(r), CENTRE[1] - distance * Math.cos(r)];
}

function recordedSession(): JsonObject[] {
  const calls: JsonObject[] = [{ call: 'deep_show', session: SESSION, doc: DOC, document: wheelDocument(), include: ['issues'], at: 1 }];
  const input = (event: JsonObject, quarterFrames: number): void => { calls.push({ call: 'input', panel: PANEL, event, at: quarterFrames * QUARTER_FRAME }); };
  const click = (pos: [number, number], quarterFrames: number): void => {
    input({ type: 'down', pos, button: 'primary' }, quarterFrames);
    input({ type: 'up', pos, button: 'primary' }, quarterFrames + 2);
  };
  const digit = (d: number, quarterFrames: number): void => {
    input({ type: 'key', code: `Digit${d}`, key: String(d), phase: 'down' }, quarterFrames);
    input({ type: 'key', code: `Digit${d}`, key: String(d), phase: 'up' }, quarterFrames + 2);
  };
  click(atBearing(90, 60), 31);
  digit(4, 61);
  click(atBearing(90, 5), 91);
  click(atBearing(315, 70), 121);
  digit(7, 151);
  calls.push({ call: 'track', doc: DOC, at: 201 * QUARTER_FRAME });
  return calls;
}

function playedAt(rate: number): HeldTrack {
  const what = `the wheel session at ${rate} fps`;
  const calls = recordedSession();
  const replies = runShow(scenarioAt(rate, temp(), DOC, SIZE, calls), what);
  expectPresented(replies[0]!, `${what}: the document with a ui.radial@1 wheel`);
  return heldTrack(replies[calls.length - 1]!, what);
}

const stamped = (e: JsonObject | undefined): string => (e ? show([e['control'], e['t'], e['value']], 300) : 'no entry');

describe('#1471.69c289bd a session replayed at 30, 60 and 120 fps gives one input-track hash', () => {
  it('#1471.69c289bd three clicks and two digit keys on an 8-option ui.radial@1 wheel, stamped between frames and played at 30, 60 and 120 fps, write entries of wheel.point and wheel.choice and one input-track hash', () => {
    const runs = RATES.map(playedAt);
    const failures: string[] = [];
    runs.forEach((run, i) => {
      for (const control of [POINT, CHOICE]) {
        if (!run.entries.some((e) => e['control'] === control)) failures.push(`at ${RATES[i]} fps the track holds no entry of ${control}: ${show(run.entries.map((e) => e['control']), 300)}`);
      }
    });
    const first = runs[0]!;
    runs.slice(1).forEach((run, i) => {
      if (run.hash === first.hash) return;
      const k = Array.from({ length: Math.max(first.entries.length, run.entries.length) }, (_, j) => j).find((j) => stamped(first.entries[j]) !== stamped(run.entries[j]));
      failures.push(k === undefined
        ? `the input-track hash at ${RATES[0]} fps is ${first.hash} and at ${RATES[i + 1]} fps ${run.hash}, with the same controls, stamps and values`
        : `the input-track hash differs: entry ${k} is ${stamped(first.entries[k])} at ${RATES[0]} fps and ${stamped(run.entries[k])} at ${RATES[i + 1]} fps`);
    });
    expect(failures, `one input-track hash at 30, 60 and 120 fps:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
