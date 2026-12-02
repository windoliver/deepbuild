import { afterEach, describe, it } from 'vitest';
import {
  AC4, FORM_COMMANDS, FORM_NUMBERS, FORM_QUOTES, about, begin, cleanup, decision, enact, makeWorld, must, replyText, startHub, stopHub, verdict, type Ran,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const QUESTION = 'What does checkToken in src/auth.js return for an expired token?';
const BREAKS: { rule: string; words: string }[] = [
  { rule: FORM_NUMBERS, words: 'checkToken returns true for an expired token, which is what #61 reports.' },
  { rule: FORM_QUOTES, words: 'Paste this into the issue:\n```\n> checkToken returns true for an expired token\n| input | result |\n```' },
  { rule: FORM_COMMANDS, words: 'checkToken returns true for an expired token. Run npm test to see the unit test fail.' },
];
const KEEPS = 'checkToken returns true for an expired token, as https://work.test/acme/shop/issues/61 reports. Run this to see the unit test fail:\n```\nnpm test\n```';
const sentBackFor = (r: Ran, rule: string): boolean => decision(r) === 'deny' && about(replyText(r), rule);

describe(`${AC4} a reply that breaks a form rule a pattern can check gets one send-back naming the rule`, () => {
  it(`${AC4} an issue named only by its number, quote bars or table pipes in text you copy, and a command outside a code block each get one send-back naming the rule, and a reply that keeps them gets none`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ mine: [FORM_COMMANDS, FORM_NUMBERS, FORM_QUOTES] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, QUESTION);
      await enact(w, AC4);
      for (const [i, { rule, words }] of BREAKS.entries()) {
        if (i) await s.typed(QUESTION);
        const first = await s.stop(words);
        must(sentBackFor(first, rule), `${AC4} the reply ${JSON.stringify(words)} breaks "${rule}" and is sent back naming it: ${decision(first)}, ${replyText(first).slice(0, 500)}`);
        const again = await s.stop(words);
        must(!sentBackFor(again, rule), `${AC4} the reply ${JSON.stringify(words)} gets one send-back for "${rule}", not a second: ${replyText(again).slice(0, 500)}`);
      }
      await s.typed(QUESTION);
      const kept = await s.stop(KEEPS);
      const named = [FORM_COMMANDS, FORM_NUMBERS, FORM_QUOTES].filter((rule) => sentBackFor(kept, rule));
      must(!named.length, `${AC4} the reply ${JSON.stringify(KEEPS)} keeps every form rule and is not sent back for ${named.join(', ')}: ${replyText(kept).slice(0, 500)}`);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
