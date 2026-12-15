import { describe, it } from 'vitest';
import { blocked, none, requireGpu, shown, useBins, useOut } from '../464/helpers.ts';
import { AC, HUB_ROLES, MOVED_TO, SLIGHT, codesIn, gradeOnto, hubLook, lutText, movesOnto, seededLut, stillReplies, stills } from './helpers.ts';

const bins = useBins(['deep-show']);
const out = useOut();

describe(`${AC[2]} deep-show holds a bound document's look to the status distance through its grade and its LUT`, () => {
  it(`${AC[2]} the still of a document that binds status is refused with status_distance for a LUT, and for a grade, that moves the lamp's role onto the running color, while a LUT that keeps every role clear draws it`, () => {
    requireGpu();
    const dir = out();
    const sand = HUB_ROLES['sand']!;
    const looks = [
      hubLook(seededLut(dir, lutText(SLIGHT, HUB_ROLES))),
      hubLook(seededLut(dir, lutText(movesOnto(sand, MOVED_TO), HUB_ROLES, 'sand'))),
      hubLook(gradeOnto(sand, MOVED_TO)),
    ];
    const [clear, ...refused] = stillReplies(bins.bin('deep-show'), dir, looks);
    if (stills(clear!) !== 1 || codesIn(clear).includes('status_distance')) blocked(`the bound document isn't drawn in a look that keeps every role clear: ${shown(clear)}`);
    none(refused.flatMap((reply, k) => {
      const what = `${['a LUT', 'a grade'][k]} that moves sand onto the ${MOVED_TO} color`;
      return [
        ...(codesIn(reply).includes('status_distance') ? [] : [`${what}: the reply carries no status_distance: ${shown(reply).slice(0, 400)}`]),
        ...(stills(reply) === 0 ? [] : [`${what}: the reply carries a still`]),
      ];
    }), `${AC[2]} the bound document's still`);
  });
});
