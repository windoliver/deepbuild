import { describe, expect, it } from 'vitest';
import { AC5, LABELS, REPO, castleOf, contrast, draw, judge, labelled, newFields, none, type Frame } from '../1992-redraft-ac5/helpers.ts';
import { BASE_PIXELS, useRenderers } from './helpers.ts';

const renderers = useRenderers();
type Doc = 'castle' | 'castle-labelled' | 'castle-labelled-fogged';
const drawn = new Map<string, Frame[]>();
function frames(which: 'mine' | 'base', name: Doc): Frame[] {
  const key = `${which}/${name}`;
  let f = drawn.get(key);
  if (f === undefined) {
    const r = which === 'mine' ? renderers.mine() : renderers.base();
    const c = castleOf(r.root);
    f = draw(r, c, name, name === 'castle' ? c.doc : labelled(c.doc, name === 'castle-labelled-fogged' ? true : undefined), renderers.out());
    drawn.set(key, f);
  }
  return f;
}

describe(`${AC5} the castle keeps the merge base's pixels, and fogged labels don't`, () => {
  it(`${AC5} ${BASE_PIXELS} the castle as committed names no new field, and its frames at the four quarter-turns of its orbit, alone and with labels that name none either, have the merge base renderer's pixel hash on this machine with no pixel differing`, () => {
    const mine = castleOf(REPO);
    none(newFields(mine.doc), 'packs/examples/castle.json names no field #1992 adds, but it names');
    none(newFields(labelled(mine.doc)), 'the labelled castle names no field #1992 adds, but it names');

    const plain = frames('base', 'castle');
    const withLabels = frames('base', 'castle-labelled');
    expect(plain.map((f) => f.frame), 'the sampled frames are the castle\'s four quarter-turns').toEqual(mine.frames);
    const misplaced: string[] = [];
    for (const [k, f] of withLabels.entries()) for (const label of Object.keys(LABELS)) {
      const seen = contrast(label, f, f, plain[k]!);
      if (seen.pixels === 0) misplaced.push(`frame ${f.frame}: ${label} covers no pixel`);
      else if (!seen.onSky) misplaced.push(`frame ${f.frame}: ${label} covers a pixel where the castle as committed draws an item, not the sky`);
    }
    none(misplaced, 'each label is drawn against the sky at each sampled time');

    const failures = [
      ...judge('the castle as committed', plain, frames('mine', 'castle')),
      ...judge('the castle with labels', withLabels, frames('mine', 'castle-labelled')),
    ];
    for (const line of failures) console.log(`${AC5} ${BASE_PIXELS} (guard): ${line}`);
    none(failures, 'this checkout draws the castle with the merge base renderer\'s pixel hash, no pixel differing');
  }, 1_800_000);

  it(`${AC5} ${BASE_PIXELS} a planted default of fog: true on text, drawn as the labelled castle with fog: true written on each label, fails the same judge at every sampled frame, naming its first differing pixel, and dims each label against the sky behind it`, () => {
    const base = frames('base', 'castle-labelled');
    const planted = frames('mine', 'castle-labelled-fogged');
    const failures = judge('the castle with fog: true on its labels', base, planted);
    for (const line of failures) console.log(`${AC5} (planted): ${line}`);
    expect(failures.length, 'the planted fog: true on the castle\'s labels fails the guard\'s judge, but the judge found no differing pixel: this renderer draws the labels as the merge base does').toBeGreaterThan(0);
    for (const f of base) {
      expect(failures.some((line) => line.includes(`frame ${f.frame} (t = ${f.t})`) && /the first differing pixel is \(\d+, \d+\)/.test(line)),
        `the planted fog: true fails at frame ${f.frame}, naming its first differing pixel; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
    }

    const behind = frames('base', 'castle');
    const undimmed: string[] = [];
    for (const [k, f] of base.entries()) for (const label of Object.keys(LABELS)) {
      const before = contrast(label, f, f, behind[k]!);
      const after = contrast(label, f, planted[k]!, behind[k]!);
      const line = `frame ${f.frame}: ${label} (${before.pixels} px) stands ${before.contrast.toFixed(2)} codes a channel off the sky as the merge base draws it, ${after.contrast.toFixed(2)} with fog: true`;
      console.log(`${AC5} (planted): ${line}`);
      if (!(after.contrast < before.contrast)) undimmed.push(line);
    }
    none(undimmed, 'fog: true dims each label at each sampled time (its contrast against the sky behind it falls)');
  }, 1_800_000);
});
