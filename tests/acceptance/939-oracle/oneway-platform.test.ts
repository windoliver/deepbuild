// Ported from rapier's crates/rapier2d/tests/issue_752_oneway_platform_normal.rs (oneway_platform_with_custom_normal),
// at commit 3406750a38286a0d3c7d0f4be2f9d53153e81d90. Copyright the upstream project's authors. Licensed under the
// Apache License, Version 2.0. No upstream code is copied: the case's setup and its two assertions are re-expressed
// against what deep-logic answers.
import { describe, expect, it } from 'vitest';
import { bakeOf } from '../190/helpers.ts';
import { IFACE } from '../939/fixtures.ts';
import {
  AC, TIMEOUT, bakeCall, carried, checkCall, fixturePiece, launchPiece, logicBin, none, onHost, packOf, prebuild, refusedOf, series, show, sideInterface, sideLib, some,
} from '../939/helpers.ts';
import { EXPORT_NAMES } from '../939/programs.ts';
import { oneWayRun } from '../939/rules.ts';

prebuild(() => { logicBin(); });

const LIFT = 3.25;
const RADIUS = 0.25;
const UPSTREAM = { platform: { half: [2, 0.1] as const, y: 0 }, ball: { y: -3, speed: 12 }, steps: 300, rate: 60, above: 1, rests: [0.2, 0.6] as const };
const CASE = {
  ledge: { x0: -UPSTREAM.platform.half[0], y0: UPSTREAM.platform.y - UPSTREAM.platform.half[1] + LIFT, x1: UPSTREAM.platform.half[0], y1: UPSTREAM.platform.y + UPSTREAM.platform.half[1] + LIFT },
  half: RADIUS, speed: UPSTREAM.ball.speed, rate: UPSTREAM.rate, steps: UPSTREAM.steps,
};

function upstreamFailures(bottom: readonly number[]): string[] {
  const centre = bottom.map((v) => v + RADIUS - LIFT);
  const out: string[] = [];
  const max = Math.max(UPSTREAM.ball.y, ...centre);
  if (!(max > UPSTREAM.above)) out.push(`ball did not pass through the platform from below (max_y = ${max})`);
  const last = centre[centre.length - 1]!;
  if (!(last >= UPSTREAM.rests[0] && last < UPSTREAM.rests[1])) out.push(`ball did not land on top of the platform (final_y = ${last})`);
  return out;
}

describe(`${AC[2]} the upstream one-way platform case, run on a library under ${IFACE}`, () => {
  it(`${AC[2]} a body launched at 12 m/s from below a 0.2 m thick one-way platform under 9.81 m/s² passes above it and then rests on its top, and the planted library whose one-way shape blocks from below fails the case`, () => {
    expect([CASE.ledge.y1 - CASE.ledge.y0, UPSTREAM.ball.y - RADIUS + LIFT].map((v) => Math.round(v * 1e9) / 1e9), 'lifted so the body starts on our floor, the platform is 0.2 m thick').toEqual([0.2, 0]);
    none(upstreamFailures(oneWayRun('none', CASE)), 'by the issue\'s step order the body passes above the platform and rests on its top');
    expect(some(upstreamFailures(oneWayRun('from_below', CASE)), 'a platform that blocks from below'), 'upstream\'s first assertion fails').toMatch(/did not pass through the platform from below/);
    expect(some(upstreamFailures(oneWayRun('none', { ...CASE, ledge: { ...CASE.ledge, x0: 5, x1: 9 } })), 'a platform the body isn\'t under'), 'upstream\'s second assertion fails').toMatch(/did not land on top of the platform/);

    const { fp, iface } = sideInterface();
    const lib = sideLib();
    const [bake] = onHost([bakeCall(launchPiece(lib, CASE, fp.assets), CASE.steps)]);
    const bottom = series(bakeOf(bake!, `the upstream case on this suite's library, linked as ${IFACE}`), 'box.bottom');
    expect(bottom.length, 'the case runs upstream\'s 300 steps').toBe(UPSTREAM.steps);
    none(upstreamFailures(bottom), 'the body passes above the platform and then rests on its top');

    const fixture = fp.fixture(iface, 'one_way');
    const blocks = iface.planted.find((id, i) => {
      const claiming = carried(fp.program(id), `planted_${i}@1`, EXPORT_NAMES, true);
      const [reply] = onHost([checkCall(fixturePiece(fixture, claiming, [packOf(claiming, `1.0.${i}`)], fp.assets))]);
      return refusedOf(reply!, `check of the one_way fixture's item linking planted library ${id}`).refusals.some((x) => x['interface'] === IFACE && x['fixture'] === fixture.id);
    });
    expect(blocks, `a planted library of ${IFACE} fails its one_way fixture: ${show(iface.planted)}`).toBeDefined();
    const [planted] = onHost([bakeCall(launchPiece(carried(fp.program(blocks!), 'planted_from_below@1', EXPORT_NAMES, false), CASE, fp.assets), CASE.steps)]);
    const stopped = series(bakeOf(planted!, 'the upstream case on the planted library, linked by its own name'), 'box.bottom');
    expect(some(upstreamFailures(stopped), 'the planted library'), 'upstream\'s first assertion rejects it').toMatch(/did not pass through the platform from below/);
  }, TIMEOUT);
});
