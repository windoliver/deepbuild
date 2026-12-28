import { join } from 'node:path';
import { describe, it } from 'vitest';
import { done, exportOnce, play, useBrowsers, webReceiptOf } from '../172/helpers.ts';
import { pageTree } from '../1045/helpers.ts';
import { AC, FULL, LINE, MURAL, TIMEOUT, collapse, docId, entry, hall, look, none, putEvidence, samples, useShow, useTemp } from './helpers.ts';

const ID = AC.ac8;
const bin = useShow([FULL]);
const temp = useTemp();
const keep = useBrowsers();
const TRACK = [entry(120, 'state', 'restored', 0), entry(300, 'state', 'now', 1)];
const STEPS = samples(8, 20, 600);
const DOC = docId(81);

describe(`${ID} the web player exposes the disclosure line's text in its accessibility tree`, () => {
  it(`${ID} at 20 sampled times the player's accessibility tree holds the line node ${LINE} with the app's text`, async () => {
    const app = look(bin(FULL), temp(), DOC, hall(DOC), STEPS, { track: TRACK }).map((s) => s.line);
    none(STEPS.flatMap((k, i) => app[i] === null ? [`step ${k}: the app draws no line`] : []), "the app's line at each sampled time");
    const evidence = temp();
    putEvidence(evidence, MURAL);
    const out = join(temp(), 'web');
    webReceiptOf(exportOnce(bin(FULL), evidence, hall(DOC), out, 'the web export of the fixture', { track: TRACK }), 'the web export of the fixture');
    const p = keep(await play(out));
    await p.tab.mustBeReady('the player of the fixture');
    const failures: string[] = [];
    for (const [i, k] of STEPS.entries()) {
      await p.tab.seekStep(k, `the seek to step ${k}`);
      await p.tab.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
      const node = (await pageTree(p.tab)).find((n) => n.id === LINE);
      if (!node) failures.push(`step ${k}: the player's accessibility tree has no node ${LINE}`);
      else if (collapse(node.name) !== collapse(app[i] ?? '')) failures.push(`step ${k}: the player's ${LINE} reads ${JSON.stringify(node.name)}, the app's ${JSON.stringify(app[i])}`);
    }
    await done(p);
    none(failures, "the player's line equals the app's at each sampled time");
  }, TIMEOUT);
});
