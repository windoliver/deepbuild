import { describe, expect, it } from 'vitest';
import {
  ID, MULTIPLY_STEP, OBJECT_ID_INPUT, acceptedAs, checkOperators, integerOnly, readingObjectId, refusedNotExact,
  requireGpu, useBin, useOut, withF32Multiply,
} from './helpers.ts';

describe(`${ID} classes are computed from the steps and the inputs, never taken from the declaration`, () => {
  const bin = useBin();
  const out = useOut();

  it(`${ID} a pass of integer steps only computes as exact, undeclared and declared exact`, () => {
    requireGpu();
    const ops = [integerOnly(), integerOnly('exact')];
    const replies = checkOperators(bin(), out(), ops);
    expect(acceptedAs(replies[0]!, ops[0]!, 'exact')).toEqual([]);
    expect(acceptedAs(replies[1]!, ops[1]!, 'exact')).toEqual([]);
  });

  it(`${ID} an integer pass with one f32 multiply computes as same_machine, is refused with not_exact naming the multiply when declared exact, and checks when declared live_only`, () => {
    requireGpu();
    const ops = [withF32Multiply(), withF32Multiply('exact'), withF32Multiply('live_only')];
    const replies = checkOperators(bin(), out(), ops);
    expect(acceptedAs(replies[0]!, ops[0]!, 'same_machine')).toEqual([]);
    expect(refusedNotExact(replies[1]!, ops[1]!, { step: MULTIPLY_STEP })).toEqual([]);
    expect(acceptedAs(replies[2]!, ops[2]!, 'live_only')).toEqual([]);
  });

  it(`${ID} an integer pass reading the core object_id target computes as same_machine and is refused with not_exact naming that input when declared exact`, () => {
    requireGpu();
    const ops = [readingObjectId(), readingObjectId('exact')];
    const replies = checkOperators(bin(), out(), ops);
    expect(acceptedAs(replies[0]!, ops[0]!, 'same_machine')).toEqual([]);
    expect(refusedNotExact(replies[1]!, ops[1]!, { input: OBJECT_ID_INPUT })).toEqual([]);
  });

  it(`${ID} planted twin: a check that takes the declared class accepts both exact declarations and the judge fails it, naming each operator`, () => {
    requireGpu();
    const ops = [withF32Multiply('exact'), readingObjectId('exact')];
    const replies = checkOperators(bin(), out(), ops, 'takes_declared_class');
    const multiply = refusedNotExact(replies[0]!, ops[0]!, { step: MULTIPLY_STEP });
    const objectId = refusedNotExact(replies[1]!, ops[1]!, { input: OBJECT_ID_INPUT });
    expect(multiply.length, `the judge fails the planted check on ${String(ops[0]!['id'])}`).toBeGreaterThan(0);
    expect(multiply.join('\n')).toContain(String(ops[0]!['id']));
    expect(objectId.length, `the judge fails the planted check on ${String(ops[1]!['id'])}`).toBeGreaterThan(0);
    expect(objectId.join('\n')).toContain(String(ops[1]!['id']));
  });
});
