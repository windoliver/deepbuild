import { describe, expect, it } from 'vitest';
import { FIELD, oblique, above, stage, unitAt, writeBattle } from './fixtures.ts';
import {
  AC, ICON_PX, MARGIN, SWITCH_PX, TIMEOUT, VIEW, bandsOf, binOf, failsNaming, fovForVertical, frameAt, framesOf, fullOnly, iconOnly, none,
  pngSize, prebuild, requireMetal, runView, topCentre, useTemp, verticalOf, viewCall, type Band, type JsonObject, type Planted,
} from './helpers.ts';

prebuild(['deep-gpu']);
const temp = useTemp();
const FOV = 40;
const HALF_FOV = fovForVertical(verticalOf(FOV) / 2);
const HIGH = 3000;
const LOW = 50;
const BANDS = 'items/army/bands';
const unitId = (slot: number): string => `army#${slot}.1`;

function bandsAt(reply: JsonObject | undefined, what: string): (Band | null)[] {
  return bandsOf(frameAt(framesOf(reply!, what), 0, what), 'army', what);
}

function sideFailures(bands: (Band | null)[], what: string): string[] {
  const failures: string[] = [];
  for (let slot = 0; slot < FIELD.n; slot++) {
    const b = bands[slot];
    if (!b) { failures.push(`${unitId(slot)} (${what}): no band reading`); continue; }
    if (b.px < SWITCH_PX * (1 - MARGIN) && !iconOnly(b)) failures.push(`${unitId(slot)} (${what}): projected size ${b.px.toFixed(2)} px is below ${SWITCH_PX} px, and it draws ${b.bands.join(' and ')}`);
    if (b.px > SWITCH_PX * (1 + MARGIN) && !fullOnly(b)) failures.push(`${unitId(slot)} (${what}): projected size ${b.px.toFixed(2)} px is above ${SWITCH_PX} px, and it draws ${b.bands.join(' and ')}`);
  }
  return failures;
}

function obliquePair(planted?: Planted): [(Band | null)[], (Band | null)[]] {
  const out = temp();
  const s = stage(out, 'field');
  const calls = [FOV, HALF_FOV].map((fov, n) => viewCall({ doc: writeBattle(out, `oblique-${n}`, s, 'field', oblique(fov), false), assets: s.assets, evaluate: [BANDS] }));
  const [base, half] = runView(binOf('deep-gpu'), out, calls, 'AC1 the oblique view at two fields of view', planted);
  return [bandsAt(base, `the oblique view at ${FOV}°`), bandsAt(half, `the oblique view at ${HALF_FOV.toFixed(2)}°`)];
}

describe(`${AC[1]} icons per unit kind by projected size`, () => {
  it(`${AC[1]} 2,000 units seen from 3,000 m up draw 2,000 icons of 16 px within 0.5 px of their projected centres, at 50 m draw full meshes, and the same views at 1080p and at 4K switch the same units with 16 px icons`, () => {
    requireMetal();
    const out = temp();
    const s = stage(out, 'field');
    const views: [string, JsonObject][] = [['3,000 m up', above(HIGH, FOV)], ['50 m up', above(LOW, FOV)], ['the oblique view', oblique(FOV)]];
    const calls = [1, 2].flatMap((scale) => views.map(([, cam], n) => viewCall({
      doc: writeBattle(out, `view-${scale}-${n}`, s, 'field', cam, false), assets: s.assets, pixel_scale: scale, evaluate: [BANDS], capture: [0], targets: ['final'],
    })));
    const replies = runView(binOf('deep-gpu'), out, calls, 'AC1 the views at 1080p and at 4K');
    const failures: string[] = [];
    const read = [1, 2].map((scale, r) => views.map(([name], n) => {
      const what = `${name} at ${scale === 1 ? '1080p' : '4K'}`;
      const reply = replies[r * views.length + n];
      const size = pngSize(out, frameAt(framesOf(reply!, what), 0, what), what);
      if (size[0] !== VIEW[0] * scale || size[1] !== VIEW[1] * scale) failures.push(`${what}: the final target is ${size.join(' × ')} px, not ${VIEW[0] * scale} × ${VIEW[1] * scale}`);
      return bandsAt(reply, what);
    }));
    for (const [r, label] of [[0, '1080p'], [1, '4K']] as const) {
      const [high, low, slant] = read[r]!;
      let icons = 0;
      for (let slot = 0; slot < FIELD.n; slot++) {
        const [x, y, z] = unitAt(FIELD, slot);
        const h = high![slot];
        if (!h || !iconOnly(h)) { failures.push(`${unitId(slot)} from 3,000 m at ${label}: draws ${h ? h.bands.join(' and ') : 'nothing'}, not its icon`); continue; }
        icons++;
        if (h.icon!.size !== ICON_PX) failures.push(`${unitId(slot)} from 3,000 m at ${label}: its icon is ${h.icon!.size} px, not ${ICON_PX}`);
        const [cx, cy] = topCentre(x, y, z, HIGH, FOV);
        const off = Math.hypot(h.icon!.at[0] - cx, h.icon!.at[1] - cy);
        if (off > 0.5) failures.push(`${unitId(slot)} from 3,000 m at ${label}: its icon is at ${h.icon!.at.map((v) => v.toFixed(2)).join(', ')}, ${off.toFixed(2)} px from its projected centre ${cx.toFixed(2)}, ${cy.toFixed(2)}`);
        const l = low![slot];
        if (!l || !fullOnly(l)) failures.push(`${unitId(slot)} at 50 m at ${label}: draws ${l ? l.bands.join(' and ') : 'nothing'}, not its full mesh`);
      }
      expect(icons, `from 3,000 m at ${label}, 2,000 icons`).toBe(FIELD.n);
      if (r === 1) {
        const hd = read[0]![2]!;
        for (let slot = 0; slot < FIELD.n; slot++) {
          const a = hd[slot]; const b = slant![slot];
          if (!a || !b) { failures.push(`${unitId(slot)} in the oblique view: no band reading at ${a ? '4K' : '1080p'}`); continue; }
          if (a.bands.join() !== b.bands.join()) failures.push(`${unitId(slot)} in the oblique view: draws ${a.bands.join(' and ')} at 1080p and ${b.bands.join(' and ')} at 4K`);
          if (Math.abs(a.px - b.px) > 1e-3 * a.px) failures.push(`${unitId(slot)} in the oblique view: projected size ${a.px.toFixed(3)} px at 1080p and ${b.px.toFixed(3)} px at 4K, not the same in the view's px`);
          if (b.icon && b.icon.size !== ICON_PX) failures.push(`${unitId(slot)} in the oblique view at 4K: its icon is ${b.icon.size} px, not ${ICON_PX}`);
        }
        const kinds = hd.filter((b): b is Band => b !== null);
        expect(kinds.some(iconOnly) && kinds.some(fullOnly), 'the oblique view at 1080p holds units on both sides of the switch').toBe(true);
      }
    }
    none(failures, 'the icons from 3,000 m, the meshes at 50 m and the same units switched at 1080p and at 4K');
  }, 2 * TIMEOUT);

  it(`${AC[1]} with the camera's vertical field of view halved, each unit switches to its icon at twice the distance, its band on the side of 12 px its projected size is`, () => {
    requireMetal();
    const [base, half] = obliquePair();
    const failures = [...sideFailures(base, `${FOV}°`), ...sideFailures(half, 'the vertical field of view halved')];
    let moved = 0;
    for (let slot = 0; slot < FIELD.n; slot++) {
      const a = base[slot]; const b = half[slot];
      if (!a || !b) continue;
      const ratio = b.px / a.px;
      if (Math.abs(ratio - 2) > 0.05) failures.push(`${unitId(slot)}: the distance at which it projects to ${SWITCH_PX} px grows ${ratio.toFixed(3)} times with the field of view halved, not twice`);
      if (iconOnly(a) && fullOnly(b)) moved++;
    }
    expect(moved, 'some units that draw icons at 40° draw full meshes at the same distance with the field of view halved').toBeGreaterThan(0);
    none(failures, 'bands by projected size at both fields of view');
  }, TIMEOUT);

  it(`${AC[1]} a planted band chosen by camera distance alone switches the same units at both fields of view and fails, naming the first unit whose projected size is on the wrong side of the band`, () => {
    requireMetal();
    const [base, half] = obliquePair('band_by_camera_distance');
    const failures = [...sideFailures(base, `${FOV}°`), ...sideFailures(half, 'the vertical field of view halved')];
    failsNaming(failures, [/^army#\d+\.1 /, /projected size [\d.]+ px is above 12 px/], 'band_by_camera_distance');
    console.log(`${AC[1]} band_by_camera_distance fails: ${failures[0]}`);
  }, TIMEOUT);
});
