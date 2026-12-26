import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, SCENE_SIZE, STEP, scenePiece, type JsonObject } from './fixtures.ts';
import { Script, ac, logicOf, prebuild, presented, runShow, useTemp } from './helpers.ts';
import { goEntries, padPress } from './surface.ts';
import { exportBundle, standardPad, useWeb, webPress, type Button } from './web.ts';

prebuild('deep-show');
const temp = useTemp();
const web = useWeb();

const FRAMES = 200;
const PADS: { button: Button; frame: number }[][] = [
  [{ button: 'start', frame: 10 }, { button: 'south', frame: 40 }, { button: 'south', frame: 70 }, { button: 'south', frame: 130 }],
  [{ button: 'start', frame: 20 }, { button: 'south', frame: 40 }, { button: 'south', frame: 90 }],
];
const GOES = PADS.flatMap((presses, slot) => presses.filter((p) => p.button === 'south').map((p) => ({ player: slot + 1, frame: p.frame })))
  .sort((a, b) => a.frame - b.frame || a.player - b.player);

describe(`${ac(6)} the co-op level plays from two pads in the web player`, () => {
  it(`${ac(6)} in headless Chrome two emulated pads write each player's entries and the page reaches the app's full-state hash at every checkpoint`, async () => {
    const id = DOC(6);
    const piece = scenePiece(id);
    const out = join(temp(), 'web');
    exportBundle(temp(), piece, out, 'the co-op level');
    const page = await web.open(out, 'the co-op level');
    const played = await page.play(PADS.map((presses) => standardPad(presses.flatMap((p) => webPress(p.button, p.frame)))), FRAMES, 'the co-op level in Chrome');
    const inPage = goEntries(played.entries);
    expect(inPage.map((e) => e.player), 'the page writes each pad\'s presses as its own player\'s, in player order where both press on one step').toEqual(GOES.map((g) => g.player));

    const s = new Script(id);
    const shown = s.present(piece.doc);
    const presses = PADS.flatMap((list, slot) => list.map((p) => ({ slot, button: p.button, at: p.frame - 0.5 + slot / 4 })));
    for (const p of presses.sort((a, b) => a.at - b.at)) padPress(s, p.slot, p.button, p.at);
    const logic = s.logic(FRAMES);
    const replies = runShow(temp(), s, { size: SCENE_SIZE, programs: [piece.program] }, 'the co-op level in the app');
    presented(replies[shown]!, 'the co-op level');
    const recorded = logicOf(replies[logic]!, 'the app\'s session').track;
    const lead = inPage[0]!.step - goEntries(recorded)[0]!.step;
    const track: JsonObject[] = recorded.map((e) => ({ ...e, t: (Math.ceil(Number(e['t']) / STEP) + lead) * STEP }));
    expect(goEntries(track), 'the app writes the page\'s entries, each at the page\'s step').toEqual(inPage);

    const again = new Script(id);
    again.present(piece.doc);
    again.logic(FRAMES, { track });
    const app = logicOf(runShow(temp(), again, { size: SCENE_SIZE, programs: [piece.program] }, 'the app on the page\'s steps')[1]!, 'the app on the page\'s steps');
    const reached = Object.keys(played.hashes).map(Number).filter((k) => k > 0 && k <= FRAMES - 1);
    expect(reached.length, 'the page holds a full-state hash each 60 steps').toBeGreaterThanOrEqual(3);
    expect(reached.map((k) => [k, played.hashes[k]]), 'the page\'s full-state hashes are the app\'s').toEqual(reached.map((k) => [k, app.hashes[k]]));
  });
});
