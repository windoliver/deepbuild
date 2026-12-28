import { describe, expect, it } from 'vitest';
import { servedAt } from '../../../packages/extension-host/src/compose.ts';
import { AC } from './world.ts';

const STATUS = { type: 'string', enum: ['ok', 'unknown'], 'x-closure': { mark: 'extensible' } };
const REFERENCED = {
  type: 'object',
  properties: { status: { $ref: '#/$defs/status' } },
  $defs: { status: STATUS },
};
const WITH_A_MAP = {
  type: 'object',
  properties: {
    status: { $ref: '#/$defs/status' },
    rows: { type: 'object', additionalProperties: { $ref: '#/$defs/row' } },
  },
  $defs: {
    status: STATUS,
    row: { type: 'object', properties: { a: { type: 'integer' }, state: { $ref: '#/$defs/status' } } },
  },
};

describe(`${AC[2]} A reading served at an earlier minor is narrowed below a reference and inside a map too`, () => {
  it(`${AC[2]} a status that is a $ref to an extensible enum of ok and unknown reads paused as unknown`, () => {
    expect(servedAt({ status: 'paused' }, REFERENCED)).toEqual({ status: 'unknown' });
  });

  it(`${AC[2]} a later minor's answer with a new member below the $ref and a new field reads unknown with the field left out`, () => {
    expect(servedAt({ status: 'paused', extra: 1 }, REFERENCED)).toEqual({ status: 'unknown' });
  });

  it(`${AC[2]} inside a map's values a field added since is left out and a member added since reads unknown`, () => {
    const served = servedAt({ status: 'ok', rows: { k: { a: 1, b: 2, state: 'paused' }, m: { a: 3, state: 'ok' } } }, WITH_A_MAP);
    expect(served).toEqual({ status: 'ok', rows: { k: { a: 1, state: 'unknown' }, m: { a: 3, state: 'ok' } } });
  });
});
