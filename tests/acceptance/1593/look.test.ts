import { describe, expect, it } from 'vitest';
import {
  AC, IGNORES_MORE_CONTRAST, MORE_CONTRAST_FLOOR, PLANTED_ACCENT, accentFailures, ask, lookWithWeakSecondary, moreContrastFailures,
  plantAccentOnRaised, plantPairUnderDistance, shippedIds, shown, statusContrastFailures, statusDistanceFailures,
} from './helpers.ts';

const T = 60 * 60_000;
const clean = () => ask({ look: 'clean' });

describe('#1593 the look guard in light and dark', () => {
  it(`${AC.shipped}: every shipped look passes #1003's guard in light and dark, each status color 3:1 on every fill by its own color, with no outline fallback`, () => {
    const failures = shippedIds().flatMap((id) => statusContrastFailures(id, ask({ look: id })));
    expect(failures, 'each shipped look\'s status colors on every fill #1003 lists, per theme').toEqual([]);
  }, T);

  it(`${AC.distance}: each state's light and dark values keep min_distance from the data roles and from each other in every shipped look`, () => {
    const failures = shippedIds().flatMap((id) => statusDistanceFailures(id, ask({ look: id })));
    expect(failures, 'each shipped look\'s status colors against each other and every role but the ground, per theme').toEqual([]);
  }, T);

  it(`${AC.distance}: a planted pair of dark status values under min_distance is refused, naming the pair`, () => {
    const answer = clean();
    expect.soft(statusDistanceFailures('clean', answer), 'the shipped clean look the plant starts from').toEqual([]);
    const plant = plantPairUnderDistance(answer);
    if (typeof plant === 'string') expect.fail(`the plant can't be made: ${plant}`);
    const refused = ask({ look: plant.look });
    const what = `the clean look with ${plant.pair[0]} at ${plant.color}, ${plant.apart.toFixed(3)} from ${plant.pair[1]} in ${plant.themes.join(' and ')}: ${shown(refused)}`;
    const named = Array.isArray(refused.pair) ? [...refused.pair].sort() : refused.pair;
    expect({ ok: refused.ok, pair: named }, what).toEqual({ ok: false, pair: [...plant.pair].sort() });
    expect(plant.themes, `the theme the refusal names: ${what}`).toContain(refused.theme);
  }, T);

  it(`${AC.accent}: a planted accent at 4.4:1 on the light raised ground is refused, naming the accent and raised`, () => {
    const answer = clean();
    expect.soft(accentFailures('clean', answer), 'the shipped clean look\'s accent, which the plant replaces in light only').toEqual([]);
    const plant = plantAccentOnRaised(answer);
    if (typeof plant === 'string') expect.fail(`the plant can't be made: ${plant}`);
    const refused = ask({ look: plant.look });
    const what = `the clean look with its light accent ${plant.color}, ${plant.onRaised.toFixed(2)}:1 on raised and ${plant.onGround.toFixed(2)}:1 on the ground: ${shown(refused)}`;
    expect({ ok: refused.ok, theme: refused.theme, role: refused.role, on: refused.on }, what).toEqual({ ok: false, theme: 'light', role: 'accent', on: 'raised' });
    expect(Math.abs(Number(refused.ratio) - PLANTED_ACCENT), `the refusal's ratio: ${what}`).toBeLessThanOrEqual(0.05);
  }, T);

  it(`${AC.more}: with Increase Contrast on, every text role clears 7:1 on every fill, in every shipped look and in a look whose secondary ink reads under 7:1 without it`, () => {
    const failures = shippedIds().flatMap((id) => moreContrastFailures(id, ask({ look: id, contrast: 'more' })));
    const weak = lookWithWeakSecondary(clean());
    if (typeof weak === 'string') expect.fail(`the look with a weak secondary ink can't be made: ${weak}`);
    const plain = ask({ look: weak.look });
    expect.soft(plain.ok, `the look whose ${weak.theme} secondary ink is ${weak.alpha} passes the guard with Increase Contrast off: ${shown(plain)}`).toBe(true);
    failures.push(...moreContrastFailures(`the clean look with its ${weak.theme} secondary ink at ${weak.alpha}`, ask({ look: weak.look, contrast: 'more' })));
    expect(failures, `every text role on every fill with Increase Contrast on, held to ${MORE_CONTRAST_FLOOR}:1`).toEqual([]);
  }, T);

  it(`${AC.more}: a planted look that ignores Increase Contrast is refused, naming the text role and the fill`, () => {
    const weak = lookWithWeakSecondary(clean());
    if (typeof weak === 'string') expect.fail(`the look with a weak secondary ink can't be made: ${weak}`);
    expect.soft(moreContrastFailures('the look the plant starts from', ask({ look: weak.look, contrast: 'more' })), 'the same look, honoring the setting').toEqual([]);
    const refused = ask({ look: weak.look, contrast: 'more', planted: IGNORES_MORE_CONTRAST });
    const under = weak.under.map((u) => u.fill);
    const what = `the look whose ${weak.theme} secondary ink ${weak.alpha} is under ${MORE_CONTRAST_FLOOR}:1 on ${under.join(', ')}, ignoring Increase Contrast: ${shown(refused)}`;
    expect({ ok: refused.ok, theme: refused.theme, role: refused.role }, what).toEqual({ ok: false, theme: weak.theme, role: 'ink_secondary' });
    expect(under, `the fill the refusal names: ${what}`).toContain(refused.on);
  }, T);
});
