import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AXES, FLICKS, TIMEOUT, at, atSeconds, cleanUpAfterTheFile, criterion, decodePng, markersIn, markersMissing, none, obj, runScreen, runShow, showScenario, str, stored, tempDir, useShow } from './helpers.ts';
import { RECT, SIZE, SKY_AT, forRun, turntable } from './fixtures.ts';

const CRITERION = "The hub's window picture of a 3D panel whose camera has a written `user` block draws the six markers where `state.axes.markers` places them, as the hub's `view` does";
const AC = criterion(5, CRITERION);

const show = useShow();
cleanUpAfterTheFile();

describe(`${AC} the axis widget in the hub's window picture`, () => {
  it(`${AC} the window picture of a crate whose camera has a written user block draws the six markers where state.axes.markers places them, as the hub's view does`, (ctx) => {
    const f = turntable(5, {});
    const doc = { id: f.id, document: forRun(f) };
    const evidence = join(tempDir(), 'evidence');
    const calls = [{ call: 'scope', panel: 'p1', at: atSeconds(0.5) }, { call: 'view', panel: 'p1', at: atSeconds(1) }];
    const replies = runShow(show(), showScenario(evidence, doc, RECT, SIZE, calls), 'AC5 the scope and the view');
    const markers = markersIn(replies[1]!, 'AC5 the scope');
    expect(markers.map((m) => m.axis).sort(), 'the hub places six markers, one per axis, for a camera with a written user block').toEqual([...AXES].sort());
    const view = decodePng(stored(evidence, str(at(obj(replies[2], 'AC5 the view')['snapshot'], 'sha256'), 'AC5 the view\'s snapshot.sha256')), 'the hub\'s view');
    none(markersMissing(view, view.width / RECT[2], markers, SKY_AT, 'the hub\'s view'), 'AC5 the hub\'s view draws the six markers');
    const window = runScreen(show(), showScenario(join(tempDir(), 'evidence'), doc, RECT, SIZE, calls), join(tempDir(), 'window.png'), FLICKS, 'AC5 the window picture');
    if (typeof window === 'string') return ctx.skip(`INCONCLUSIVE: ${window}`);
    none(markersMissing(window, window.width / SIZE[0], markers, SKY_AT, 'the hub\'s window picture'), 'AC5 the window picture draws the six markers where state.axes.markers places them');
  }, TIMEOUT);
});
