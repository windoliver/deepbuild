import { describe, expect, it } from 'vitest';
import {
  AC, CLOAK, GREY, KEY, SKIN, TIMEOUT, askedKeyProblems, drawingArgs, drawsOnTheAskedGround, failsNaming, figure, job, keyRecordProblems, none, openWorld,
  pngOf, statusOf, type Outcome,
} from './helpers.ts';

const CLOAKED = figure(GREY, [[0, 0, 24, 10, CLOAK], [0, 10, 24, 12, SKIN]]);
const CLOAK_HIDDEN = figure(GREY, [[0, 10, 24, 12, SKIN]]);

async function violetCloakJob(plant?: string): Promise<{ problems: string[]; reply: Outcome }> {
  const w = await openWorld(plant ? { plant } : {});
  drawsOnTheAskedGround(w, [CLOAK_HIDDEN, CLOAKED]);
  const from = w.provider.submits.length;
  const reply = await job(w, drawingArgs(w, 'a wanderer in a violet cloak, turning round', 2, pngOf(CLOAKED)));
  const what = 'the drawing whose reference wears a violet cloak over 12% of its opaque pixels';
  return {
    reply,
    problems: [
      ...askedKeyProblems(w, from, KEY.green, what),
      ...keyRecordProblems(w, reply, 2, { color: KEY.green, chosen: 'auto', lean: { magenta: 0.12, green: 0, blue: 0 } }, what),
    ],
  };
}

describe(`${AC[1]} a violet cloak in the approved reference moves the ask to a green ground`, () => {
  it(`${AC[1]} a drawing whose reference wears a violet cloak on 12% of its opaque pixels asks for #00ff00, and every frame's made_by and the record say {color: #00ff00, chosen: auto, lean: {magenta: 0.12, green: 0, blue: 0}}`, async () => {
    none((await violetCloakJob()).problems, 'the violet-cloak drawing');
  }, TIMEOUT);

  it(`${AC[1]} planted key-always-magenta asks for #ff00ff, the magenta cut keys part of the cloak away, and the run fails drawing.reference naming frame 1, the frame that shows the cloak`, async () => {
    const { problems, reply } = await violetCloakJob('key-always-magenta');
    failsNaming(problems, /asks "#ff00ff", not #00ff00/, 'the violet-cloak drawing under key-always-magenta');
    expect(statusOf(reply), `the magenta-keyed drawing fails: ${reply.text.slice(0, 1500)}`).toBe('failed');
    expect(reply.value.check, `the failing check is #125's reference reading: ${reply.text.slice(0, 1500)}`).toBe('drawing.reference');
    const reason = String(reply.value.reason ?? '');
    expect(/\bframe[ .]1\b/.test(reason) && !/\bframe[ .]0\b/.test(reason), `the failure names frame 1 and not frame 0, which hides the cloak: ${reason.slice(0, 1500)}`).toBe(true);
  }, TIMEOUT);
});
