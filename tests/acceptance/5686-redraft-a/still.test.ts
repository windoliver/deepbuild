import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { type Fn3, cube, tetrahedral } from '../3968/helpers.ts';
import { type JsonObject, type Lin, REPO, blocked, decode8, fromHex, none, obj, requireGpu, shown, str, useBins, useOut } from '../464/helpers.ts';
import { AC, HUB_ROLES, MOVED_TO, SLIGHT, codesIn, gradeOnto, hubLook, movesOnto, seededLut, stillReplies, stills } from '../5686/helpers.ts';

const bins = useBins(['deep-show']);
const out = useOut();

const SHIPPED = obj(JSON.parse(readFileSync(join(REPO, 'crates/deep-canvas-marks/looks/clean.json'), 'utf8')), 'the look the build ships');
const STATUS = obj(SHIPPED['status'], "the shipped look's status map");
const DISTANCE = 0.1;

const boundLook = (finish: JsonObject): JsonObject => hubLook({ status: STATUS, palette: { paper: '#ffffff', ...HUB_ROLES }, ...finish });

const linear = (hex: string): Lin => decode8(fromHex(hex));
function oklab(c: Lin): Lin {
  const [l, m, s] = [
    Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]), Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]), Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]),
  ];
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function nearestStatus(c: Lin): { state: string; distance: number } {
  const [l, a, b] = oklab(c);
  const all = Object.entries(STATUS).map(([state, hex]) => { const s = oklab(linear(str(hex, state))); return { state, distance: Math.hypot(l - s[0], a - s[1], b - s[2]) }; });
  return all.reduce((x, y) => (y.distance < x.distance ? y : x));
}
function lutText(f: Fn3, moved?: string): string {
  const lut = cube(33, f, 'status check');
  for (const [role, hex] of Object.entries(HUB_ROLES)) {
    const { state, distance } = nearestStatus(tetrahedral(lut, linear(hex)));
    const asMeant = role === moved ? state === MOVED_TO && distance < DISTANCE / 2 : distance > DISTANCE + 0.02;
    if (!asMeant) blocked(`the LUT leaves ${role} ${distance.toFixed(3)} from ${state}, where ${role === moved ? `it should sit on ${MOVED_TO}` : 'it should be clear of every status color'}`);
  }
  return lut.text;
}

describe(`${AC[2]} deep-show holds a bound document's look to the status distance through its grade and its LUT`, () => {
  it(`${AC[2]} the still of a document that binds status is refused with status_distance for a LUT, and for a grade, that moves the lamp's role onto the running color, while a LUT that keeps every role clear draws it`, () => {
    requireGpu();
    const dir = out();
    const sand = HUB_ROLES['sand']!;
    const looks = [
      boundLook(seededLut(dir, lutText(SLIGHT))),
      boundLook(seededLut(dir, lutText(movesOnto(sand, MOVED_TO), 'sand'))),
      boundLook(gradeOnto(sand, MOVED_TO)),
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
