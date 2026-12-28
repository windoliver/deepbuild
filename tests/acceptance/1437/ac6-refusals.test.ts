import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, litLook, lookCheck, useBuild } from './helpers.ts';

const bin = useBuild('render');

describe(`AC6 ${AC[6]} a look that lights a fixed role`, () => {
  it(`AC6 ${AC[6]} the look check refuses a look that lights a status mark or the question card, naming the role, and takes one that lights the raised ground`, () => {
    const [mark, card, raised] = lookCheck(bin(), [
      litLook({ materials: { raised: 'plastic', status_mark: 'metal' } }, 'lit-1437-status-mark'),
      litLook({ materials: { raised: 'plastic', card: 'glass' } }, 'lit-1437-card'),
      litLook({ materials: { raised: 'metal' } }, 'lit-1437-raised'),
    ]);
    expect(mark, 'the look that lights the status mark is refused, naming the role').toMatchObject({ ok: false, code: 'lit_fixed_role', role: 'status_mark' });
    expect(card, 'the look that lights the question card is refused, naming the role').toMatchObject({ ok: false, code: 'lit_fixed_role', role: 'card' });
    expect(raised, `the look that lights only the raised ground is taken: ${JSON.stringify(raised).slice(0, 400)}`).toMatchObject({ ok: true });
  }, TIMEOUT);
});
