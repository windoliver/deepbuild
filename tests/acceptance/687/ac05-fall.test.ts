import { describe, expect, it } from 'vitest';
import {
  AC, BODY, CONTROL, DROP_J, G, IMPACT_SPEED, JOULES, M, TIMEOUT, bakeCall, bakeOf, contactOf, entryOf, evalAt, lesson, onPiece, stepOf, track, useFolders, useShow, valuesOf,
} from './helpers.ts';

const ID = AC[5];
const bin = useShow();
const folder = useFolders();
const JARS = [JOULES('gravitational'), JOULES('kinetic'), JOULES('thermal')];

describe(`${ID} the book falls in the physics world and the jars read its measured energy`, () => {
  it(`${ID} from 11.77 J at the push, gravitational plus kinetic stays within 0.25 J to the contact, the contact reads ½ m v² at 5.42 m/s, and at rest thermal holds the 11.77 J lost`, () => {
    const piece = lesson();
    const list = track();
    const step = stepOf(piece);
    const push = entryOf(list, CONTROL.push);
    const [first] = onPiece(bin(), folder(), piece, [bakeCall(list)], 'the fall baked');
    const bake = bakeOf(first, 'the fall baked');
    const states = bake.bodies[BODY];
    expect(states?.length, `the bake holds the ${BODY}'s states`).toBeGreaterThan(0);
    const contact = contactOf(bake, 'the fall');
    const rest = states!.length - 1;
    const y0 = states![rest]!.pos[1];
    const pushed = Math.ceil(push.t / step);
    expect(Math.hypot(...states![rest]!.linear), 'the book is at rest at the end of the bake').toBeLessThan(1e-6);
    expect(Math.abs(M * G * (states![pushed]!.pos[1] - y0) - DROP_J), `the book's centre is 1.5 m above its rest on the page at the push`).toBeLessThan(0.005);
    const steps = Array.from({ length: contact.step - pushed + 1 }, (_, i) => pushed + i);
    const r = onPiece(bin(), folder(), piece, [...steps, contact.step, rest].map((k) => evalAt(k * step, { paths: JARS, track: list })), 'the jars through the fall');
    const failures: string[] = [];
    steps.forEach((k, i) => {
      const v = valuesOf(r[i], `the jars at step ${k}`);
      const [gp, kin] = [Number(v[JOULES('gravitational')]), Number(v[JOULES('kinetic')])];
      const want = M * G * (states![k]!.pos[1] - y0);
      if (Math.abs(gp - want) > 1e-9) failures.push(`step ${k}: the gravitational jar reads ${gp} J, m g (y − y₀) is ${want} J`);
      if (Math.abs(gp + kin - DROP_J) > 0.25) failures.push(`step ${k}: gravitational plus kinetic is ${gp + kin} J, not within 0.25 J of ${DROP_J}`);
    });
    expect(failures, 'the jars from the push to the contact').toEqual([]);
    expect(contact.speed, 'the contact occurrence has a speed').not.toBeNull();
    expect(Math.abs(contact.speed! - IMPACT_SPEED), `the contact's speed ${contact.speed} m/s is within 0.1 of ${IMPACT_SPEED.toFixed(2)} m/s`).toBeLessThan(0.1);
    const atHit = valuesOf(r[steps.length], 'the jars at the contact');
    expect(Math.abs(Number(atHit[JOULES('kinetic')]) - 0.5 * M * contact.speed! ** 2), 'the kinetic jar at the contact reads ½ m v² of its speed').toBeLessThan(1e-9);
    const still = valuesOf(r[steps.length + 1], 'the jars at rest');
    expect(Math.abs(Number(still[JOULES('kinetic')])), 'the kinetic jar reads 0 J at rest').toBeLessThan(1e-9);
    const atPush = valuesOf(r[0], 'the jars at the push');
    const lost = Number(atPush[JOULES('gravitational')]) + Number(atPush[JOULES('kinetic')]) - Number(still[JOULES('gravitational')]) - Number(still[JOULES('kinetic')]);
    expect(Math.abs(Number(still[JOULES('thermal')]) - lost), `the thermal jar at rest reads the ${lost} J the other two lost`).toBeLessThan(1e-9);
    expect(Math.abs(Number(still[JOULES('thermal')]) - DROP_J), 'the thermal jar at rest reads 11.77 J').toBeLessThan(0.005);
  }, TIMEOUT);
});
