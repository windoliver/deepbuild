import { describe, expect, it } from 'vitest';
import { PACK_AT, Session, TIMEOUT, VIEW, entriesOn, heldTrack, prebuildShow, presented, runShow, scenarioAt, show, useTemp, type Held, type JsonObject } from './helpers.ts';

prebuildShow();
const temp = useTemp();

const DOC = '01JB1471RB0000000000000001';
const CENTRE: [number, number] = [VIEW[0] / 2, VIEW[1] / 2];
const PLACES = ['W', 'E', 'S', 'N', 'NE', 'SE', 'SW', 'NW'];
const RATES = [30, 60, 120];

function at(bearingDegrees: number, distance: number): [number, number] {
  const theta = (bearingDegrees * Math.PI) / 180;
  return [CENTRE[0] + distance * Math.sin(theta), CENTRE[1] - distance * Math.cos(theta)];
}

function wheelDocument(): JsonObject {
  return {
    format: 1, id: 'wheel-replay', profile: 'figure', title: 'A wheel of eight options', description: 'One ui.radial@1 wheel at the centre of the view, its options labelled by their places.',
    size: [...VIEW], seed: 1471, camera: 'cam', budget: { class: 'figure' }, transport: { span: '2s', frame_rate: [60, 1] },
    requires: { modules: { input: '^1', logic: '^1' } }, packs: [PACK_AT],
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [CENTRE[0], CENTRE[1], 0], view_width: VIEW[0] } },
      wheel: { id: 'wheel', kind: 'ui.radial@1', name: 'Wheel', order: 'a1', params: { options: PLACES.map((label) => ({ label })) }, at: { pos: [CENTRE[0], CENTRE[1], 0] } },
    },
    controls: {},
  };
}

function sessionOffEveryFrameGrid(): { session: Session; shown: number; track: number } {
  const session = new Session();
  const shown = session.present(DOC, wheelDocument());
  session.click(at(90, 60), 12.37);
  session.digit(4, 20.61);
  session.click(at(200, 6), 30.83);
  session.holdAndFlick(at(180, 60), [at(135, 64), at(45, 68)], at(0, 70), 40.19, 1.13);
  const track = session.track(DOC, 60.41);
  return { session, shown, track };
}

function firstDifference(a: Held, b: Held): string {
  const n = Math.max(a.entries.length, b.entries.length);
  for (let k = 0; k < n; k += 1) {
    if (JSON.stringify(a.entries[k]) !== JSON.stringify(b.entries[k])) return `entry ${k}: ${show(a.entries[k] ?? 'no entry', 400)} against ${show(b.entries[k] ?? 'no entry', 400)}`;
  }
  return 'the same entries';
}

describe('#1471.69c289bd the wheel\'s session at three frame rates', () => {
  it('#1471.69c289bd one session on the wheel, a click, a digit key, a dead-zone click and a hold and flick, none on a frame, replayed at 30, 60 and 120 fps gives one input-track hash', () => {
    const runs = RATES.map((fps) => {
      const { session, shown, track } = sessionOffEveryFrameGrid();
      const replies = runShow(scenarioAt(fps, temp(), DOC, session.calls), `the wheel's session at ${fps} fps`);
      presented(replies[shown]!, `the wheel's document at ${fps} fps`);
      return { fps, held: heldTrack(replies[track]!, `the wheel's session at ${fps} fps`) };
    });
    for (const { fps, held } of runs) {
      expect(entriesOn(held, 'wheel.point').length, `at ${fps} fps the track holds the presses and releases on wheel.point: ${show(held.entries, 1200)}`).toBeGreaterThanOrEqual(2);
      expect(entriesOn(held, 'wheel.choice').length, `at ${fps} fps the track holds the digit key's entry on wheel.choice: ${show(held.entries, 1200)}`).toBeGreaterThanOrEqual(1);
    }
    const first = runs[0]!;
    const parted = runs.slice(1).filter((r) => r.held.hash !== first.held.hash)
      .map((r) => `at ${first.fps} and ${r.fps} fps the hashes are ${first.held.hash} and ${r.held.hash}, with ${firstDifference(first.held, r.held)}`);
    expect(parted, 'one input-track hash at 30, 60 and 120 fps').toEqual([]);
  }, TIMEOUT);
});
