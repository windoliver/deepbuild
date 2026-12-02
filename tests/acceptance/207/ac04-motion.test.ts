import { describe, expect, it } from 'vitest';
import { DOC, Script, TIMEOUT, atSeconds, binOf, criterion, fmt, logicOf, none, numbersAt, on, prebuild, presented, refusedNaming, runShowWith, scenario, show, trackOf, useTemp, type JsonObject } from './helpers.ts';
import { MOTION_WRITES, TILT_DEGREES, deviceControl, fallbackSlider, motionProgram, piece, tiltOf, tilted } from './fixtures.ts';

const CRITERION = "A document whose control names motion@1 opens on a build whose backends offer it, and is refused with module_missing, naming motion@1, on a test build without that backend; and a planted build that opens it there anyway, reading zeros, fails the fixture's recorded 30° tilt, naming the control";
const AC = criterion(4, CRITERION);

prebuild('deep-show', 'no-motion');
const temp = useTemp();

const D = DOC(4);
const CLASS = 'motion@1';
const CONTROL = 'tilt';
const PLANTED = 'input_opens_without_backend';
const STEPS = 180;
const motionDoc = (evidence: string): JsonObject => piece(evidence, {
  title: 'tilted pad', controls: { [CONTROL]: deviceControl(CLASS, { fallback: 'lean' }), lean: fallbackSlider('Lean') },
  rules: { id: 'pad', program: motionProgram(), reads: [CONTROL], writes: MOTION_WRITES },
});

function played(bin: string, planted?: string): { shown: JsonObject; failures: string[] } {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(D, motionDoc(evidence));
  for (let k = 0; k < 10; k++) s.device(CLASS, tilted(), atSeconds(1 + k * 0.05));
  const track = s.track(D);
  const logic = s.logic(D, STEPS);
  const r = runShowWith(bin, scenario(evidence, { [D]: 'p1' }, s.calls), `the tilted pad${planted ? ` on the planted ${planted}` : ''}`, planted);
  if (r[shown]!['outcome'] !== 'presented') return { shown: r[shown]!, failures: [] };
  const failures: string[] = [];
  const entries = on(trackOf(r[track]!, 'the pad\'s track'), CONTROL);
  if (entries.length !== 10) failures.push(`the control ${CONTROL} holds ${entries.length} entries of the ten recorded readings`);
  const accel = numbersAt(logicOf(r[logic]!, 'the pad\'s logic'), STEPS - 1, 'pad.accel');
  const degrees = tiltOf(accel);
  if (!(Math.abs(degrees - TILT_DEGREES) <= 0.05)) failures.push(`the control ${CONTROL} reads the acceleration ${show(accel)} (1/4,096 g), a tilt of ${fmt(degrees)}°, not the fixture's recorded ${TILT_DEGREES}°`);
  return { shown: r[shown]!, failures };
}

describe(`${AC} a motion@1 document on builds with and without its backend`, () => {
  it(`${AC} a document whose control names motion@1 opens on a build whose backends offer it`, () => {
    expect(Math.abs(tiltOf(tilted()['accel'] as number[]) - TILT_DEGREES), 'the fixture records a 30° tilt').toBeLessThan(0.05);
    const { shown, failures } = played(binOf('deep-show'));
    presented(shown, 'the motion@1 document on the default build');
    none(failures, 'the recorded tilt read on the default build');
  }, TIMEOUT);

  it(`${AC} is refused with module_missing, naming motion@1, on a test build without that backend`, () => {
    const { shown } = played(binOf('no-motion'));
    none(refusedNaming(shown, 'module_missing', 'the motion@1 document on the build without the motion backend', CLASS), 'the refusal');
  }, TIMEOUT);

  it(`${AC} a planted build that opens it there anyway, reading zeros, fails the fixture's recorded 30° tilt, naming the control`, () => {
    const { shown, failures } = played(binOf('no-motion'), PLANTED);
    presented(shown, `the motion@1 document on the build without the backend, --planted ${PLANTED}`);
    expect(failures.some((f) => f.includes(`control ${CONTROL}`) && f.includes(`${TILT_DEGREES}°`)), `reading zeros fails the recorded ${TILT_DEGREES}° tilt, naming the control ${CONTROL}: ${show(failures)}`).toBe(true);
  }, TIMEOUT);
});
