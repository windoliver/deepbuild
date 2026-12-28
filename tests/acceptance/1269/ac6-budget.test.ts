import { describe, expect, it } from 'vitest';
import { ABOUT, TIMEOUT, WEB_RUNNER, bakeCall, bakeOf, checkCall, inChrome, logicBin, num, obj, onHost, prebuild, show, str, webPlanCall, type Bake, type JsonValue } from '../190/helpers.ts';
import { AC, ITEM, alive, framesOf, piece, playbackCall, roadsOf } from './helpers.ts';
import { CAR, FLEET, RATE, fleet } from './scenes.ts';

prebuild(() => { logicBin(); });

type Host = 'app' | 'web';
const LIMIT_MS: Record<Host, number> = { app: 2, web: 4 };
const STEPS: Record<Host, number> = { app: 10 * RATE, web: 2 * RATE };
function reading(host: Host, bake: Bake, nsPerFuel: number): { status: 'PASS' | 'FAIL'; shown: string } {
  const fuel = Math.max(...bake.steps.map((s) => s.items[ITEM]!.fuel));
  const ms = (fuel * nsPerFuel) / 1e6;
  const whole = bake.traps.length === 0 && bake.steps.length === STEPS[host];
  return { status: whole && ms <= LIMIT_MS[host] ? 'PASS' : 'FAIL', shown: `${host}: the busiest of ${bake.steps.length} steps takes ${fuel} fuel, ${ms.toFixed(3)} ms against ${LIMIT_MS[host]} ms, traps ${show(bake.traps as unknown as JsonValue)}` };
}

describe(`${AC[6]} the step's budget with 2,000 vehicles`, () => {
  it(`${AC[6]} with 2,000 vehicles a step takes at most 2 ms on the reference Mac and 4 ms in headless Chrome, by the step meter`, async () => {
    const scene = fleet();
    const { lanes } = roadsOf(onHost([checkCall(piece(scene))])[0]!);
    const arriving = lanes.flatMap((l, lane) => (l.line.startsWith('in') ? [lane] : []));
    expect(arriving.length, 'lanes that lead to a light').toBe(FLEET.avenues * FLEET.lanes);
    const p = piece(scene, arriving.flatMap((lane) => Array.from({ length: FLEET.cars }, (_, n) => ({ lane, before: FLEET.first + FLEET.spacing * n, speed: FLEET.speed, class: CAR }))));
    const at = [0, STEPS.web - 1, STEPS.app - 1];
    const [about, source, plan, played, bare] = onHost([ABOUT, WEB_RUNNER, webPlanCall(p, STEPS.web), playbackCall(p, STEPS.app, at), { ...bakeCall(p, STEPS.app), arrays: [] }]);
    expect([...framesOf(played!).values()].map((f) => alive(f).length >= 2000), `2,000 vehicles or more are present at steps ${at.join(', ')}`).toEqual([true, true, true]);
    expect(plan!['ok'], `web_plan gives the fleet's request: ${show(plan)}`).toBe(true);
    const chrome = await inChrome(str(source!['source'], 'web_runner.source'), [plan!['request']!]);
    const ns = obj(about!['ns_per_fuel'], 'about.ns_per_fuel');
    const readings = [
      reading('app', bakeOf(bare!, 'the fleet in the app'), num(ns['app'], 'the app\'s ns a fuel unit')),
      reading('web', bakeOf(obj(chrome.replies[0], 'the fleet in Chrome'), 'the fleet in headless Chrome', true), num(ns['web'], 'Chrome\'s ns a fuel unit')),
    ];
    expect(readings.map((r) => r.status), readings.map((r) => r.shown).join('; ')).toEqual(['PASS', 'PASS']);
  }, TIMEOUT);
});
