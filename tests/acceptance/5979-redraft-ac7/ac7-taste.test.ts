import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanBuilds, gpu } from '../524/helpers.ts';
import { AC } from '../5979/fixtures.ts';
import { TIMEOUT, logicBin, none, prebuild, prebuildLogic, useTemp } from '../5979/helpers.ts';
import { backOnFoot, besideAtRest, courseIn, framedLargeEnough, keptRecording, keptStill, recordedCall, redrawnWorld, seatedOnTheMove, stillsOf, strayFromTheRun, walkerRun } from './helpers.ts';
import { RECORDING_FPS, asHeld, besideTheCar, carCorners, followingTheWalker, headAndFeet, recordingCall, stillCall, townScene, type View } from './scene.ts';

prebuildLogic(() => { logicBin(); });
prebuild(['shipped']);
cleanBuilds();
const temp = useTemp();

const SHOWS = [besideAtRest, seatedOnTheMove, backOnFoot];

describe(`${AC[7]} one taste call on the canvas's own pictures of a character that boards a car, drives it and walks on`, () => {
  it(`${AC[7]} stills of the character beside the car, seated in it and back on foot after the drive, and a recording of the walker bot's run, all drawn by the canvas from that run's own world, look right by the call recorded on them`, async () => {
    const bot = await walkerRun();
    const pictures = bot.seconds * RECORDING_FPS;
    const world = redrawnWorld(townScene('the-run', bot.seconds, { shot: { position: [5, 5, 5], target: [0, 0, 0] } }), bot);
    none(strayFromTheRun(bot.published, world.walker), 'the redrawn town is the walker bot\'s run');
    const stills = stillsOf(world, courseIn(world));
    none(stills.flatMap((s, k) => SHOWS[k]!(world, s.step).map((why) => `${s.name}: ${why}`)), 'each still shows what its name says');

    const out = temp();
    const written = (name: string, view: View): string => {
      const file = join(out, `${name}.json`);
      writeFileSync(file, JSON.stringify(asHeld(townScene(name, bot.seconds, view))));
      return file;
    };
    const drawn = gpu(out, [
      ...stills.map(({ name, step }) => {
        const [walker, car] = [world.walker[step]!, world.car[step]!];
        return stillCall(written(name, besideTheCar(walker, car)), step, [...headAndFeet(walker), ...carCorners(car)], bot.track);
      }),
      recordingCall(written('walker-run', followingTheWalker(world.walker, pictures)), pictures, bot.track),
    ]);
    stills.forEach(({ name }, k) => framedLargeEnough(drawn[k]!, 2, name));
    const screenshots = stills.map(({ name }, k) => keptStill(out, drawn[k]!, name));
    const recordings = [keptRecording(out, drawn[stills.length]!, pictures, 'walker-run')];
    expect(recordedCall(screenshots, recordings), 'the recorded taste call').toBe('looks_right');
  }, 4 * TIMEOUT);
});
