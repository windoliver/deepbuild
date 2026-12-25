import { describe, expect, it } from 'vitest';
import { TIMEOUT, checkCall, int, logicBin, onHost, prebuild, show, type JsonObject } from '../190/helpers.ts';
import { AC, STEP_RULES, alongLane, between, crossedLine, framesOf, judgeCall, passes, piece, plantedPiece, playbackCall, roadsOf, ruleOf, uncounted, type Frame, type Roads } from './helpers.ts';
import { CROSS_STOPS, DWELL, RATE, STREETCAR, crossing, light, onPlane } from './scenes.ts';

prebuild(() => { logicBin(); });

const SCENE = crossing();
const STEPS = 900 * RATE;
let ran: JsonObject[] | undefined;
const reference = (): JsonObject[] => (ran ??= onHost([checkCall(piece(SCENE)), judgeCall(piece(SCENE), STEPS)]));

interface Seen { roads: Roads; earlier: Frame; before: Frame; now: Frame; step: number; vehicle: number }
interface Plant { name: string; rule: string; wrong: string; seen: (s: Seen) => boolean }
const PLANTS: Plant[] = [
  {
    name: 'roads_ignores_red', rule: 'roads.red', wrong: 'ignores red',
    seen: ({ roads, before, now, step, vehicle }) => {
      const line = crossedLine(roads, before, now, vehicle);
      return line !== null && [step - 1, step].some((k) => light(SCENE.plans[0]!.phases, line.line, k / RATE) !== 'green');
    },
  },
  {
    name: 'roads_drives_backwards', rule: 'roads.lanes', wrong: 'lets a vehicle drive a one-way lane backwards',
    seen: ({ roads, before, now, vehicle }) => {
      const lane = roads.lanes[now.lane[vehicle]!];
      const facing = now.heading[vehicle]!;
      return now.alive[vehicle] === true && lane !== undefined && ['south', 'north'].includes(lane.line)
        && (alongLane(lane, [0, 0], [Math.cos(facing), Math.sin(facing)]) < 0 || (before.alive[vehicle] === true && alongLane(lane, before.pos[vehicle]!, now.pos[vehicle]!) < 0));
    },
  },
  {
    name: 'roads_drops_vehicle', rule: 'roads.conserve', wrong: 'drops a vehicle at a junction',
    seen: ({ before, now, vehicle }) => before.alive[vehicle] === true && now.alive[vehicle] === false && between(before.pos[vehicle]!, [0, 0]) < 40 && uncounted(before) === 0 && uncounted(now) > 0,
  },
  {
    name: 'roads_no_dwell', rule: 'roads.dwell', wrong: 'has no dwell',
    seen: ({ earlier, now, vehicle }) => now.class[vehicle] === STREETCAR && CROSS_STOPS.some((s) => between(now.pos[vehicle]!, onPlane(s.at)) < 60)
      && (earlier.alive[vehicle] !== true || between(earlier.pos[vehicle]!, now.pos[vehicle]!) > 1),
  },
];

describe(`${AC[2]} planted wrong libraries fail, naming the vehicle and the step`, () => {
  it.each(PLANTS)(`${AC[2]} a library that $wrong fails $rule, which the reference library passes`, ({ name, rule, seen }) => {
    const [check, judged] = reference();
    passes(judged!, STEP_RULES, STEPS);
    const p = plantedPiece(SCENE, name);
    const r = ruleOf(onHost([judgeCall(p, STEPS)])[0]!, rule);
    expect(r.verdict, `${name} fails ${rule}`).toBe('FAIL');
    const [vehicle, step] = [int(r.fails[0]?.['vehicle'], 'the vehicle its first fail names'), int(r.fails[0]?.['step'], 'the step it names')];
    const at = [Math.max(0, step - DWELL * RATE), step - 1, step];
    const frames = framesOf(onHost([playbackCall(p, step + 1, at)])[0]!);
    const [earlier, before, now] = at.map((k) => frames.get(k)!) as [Frame, Frame, Frame];
    expect(seen({ roads: roadsOf(check!), earlier, before, now, step, vehicle }), `the run shows it at the vehicle and the step named: ${show(r.fails[0])}`).toBe(true);
  }, TIMEOUT);
});
