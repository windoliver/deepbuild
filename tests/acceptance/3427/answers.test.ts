import '../55/env.ts';
import { afterEach, it } from 'vitest';
import { cleanup } from '../55/helpers.ts';
import { AC } from './run.ts';
import { QUIET, acpSession, placedAfterTheTurn, quietFacts } from './world.ts';

afterEach(cleanup, 120_000);

it(`${AC.copilot} an answer to an ask of a Copilot session whose turn is running is placed once, after that turn ends, and the hub's delivery outcome for it reads next_prompt`, async () => {
  const w = await acpSession('copilot');
  await placedAfterTheTurn(w, AC.copilot, `Copilot session ${w.f.session} (paseo agent ${w.f.agent.id})`);
}, 400_000);

it(`${AC.quiet} a provider whose entry in paseo's facts says nothing about steering gets the answer to its ask only at idle, after its running turn ends`, async () => {
  const { dir } = quietFacts();
  const w = await acpSession(QUIET, { facts: dir });
  await placedAfterTheTurn(w, AC.quiet, `provider ${QUIET}, whose entry in paseo's facts says nothing about steering (session ${w.f.session}, paseo agent ${w.f.agent.id})`);
}, 400_000);
