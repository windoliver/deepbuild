import { describe, expect, it } from 'vitest';
import { AC1, cargo, errorsOf, MINUTE } from './helpers.ts';

const TEST = 'ac1_eaa170aa_an_ask_whose_later_ended_is_back_in_needs_you';

describe('#2135 AC1 an ask whose Later has ended is back in the app\'s Needs you', () => {
  it(`AC1 ${AC1} a View with one ask: after a core ask.created, a core ask.later and a core ask.batched naming the ask, the row's status is shown`, () => {
    const r = cargo(['test', '--locked', '-p', 'deep-app', '--test', 'acceptance_2135', '--', '--exact', TEST, '--nocapture']);
    const out = `${r.stdout}\n${r.stderr}`;
    if (!/Running [^\n]*acceptance_2135/.test(out)) throw Error(`BLOCKED: deep-app's acceptance_2135 test didn't build or run: ${errorsOf(r.stderr)}`);
    expect(out, `deep-app's View, ${TEST}`).toMatch(/running 1 test/);
    const panic = /panicked at [^\n]*\n([\s\S]*?)\n\n/.exec(out)?.[1]?.trim() ?? '';
    expect(r.status, `deep-app's View after ask.created, ask.later and ask.batched: ${panic || out.slice(-2000)}`).toBe(0);
    expect(out).toMatch(/test result: ok\. 1 passed/);
  }, 60 * MINUTE);
});
