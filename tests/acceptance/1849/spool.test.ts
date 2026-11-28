import '../55/env.ts';
import { afterEach, expect, it } from 'vitest';
import { about, claimDone, cleanup, commitFalseDone, deepServer, events, kinds, said, turnEnds, turnStarts, within, type Ev } from '../55/helpers.ts';
import { AC, asks, copilotThroughPaseo, restartTheHub, shellRequest, spooled, spooledFor, stopTheHub, type World } from './world.ts';

afterEach(cleanup, 120_000);

const PROMPT = 'Make the cart total take the 10% discount off.';
const stopsOf = (evs: readonly Ev[], w: World): Ev[] => evs.filter((e) => e.kind === 'agent.stop' && about(e, w.f.session));
const requestsOf = (evs: readonly Ev[], w: World): Ev[] => evs.filter((e) => e.kind === 'permission.request' && about(e, w.f.session));
const verdictsOf = (evs: readonly Ev[], claim: string): Ev[] => evs.filter((e) => e.kind === 'verdict.made' && (String(e.subject) === claim || String(e.data?.claim) === claim));

it(`${AC.spooled} with the hub stopped, a Copilot turn end and a permission request through paseo are each recorded once after the hub starts, and the turn end's stop is judged then, as a spooled deep-hook stop is`, async () => {
  const w = await copilotThroughPaseo();
  await turnStarts(w.host, w.f, 't1', PROMPT);
  const mcp = await deepServer(w.home, w.repo.dir, w.servers);
  const claim = await claimDone(mcp, commitFalseDone(w.repo.dir));
  mcp.stop();

  await stopTheHub(w);
  const request = shellRequest(w.f, 'Bash', 'npm test');
  await asks(w, request);
  const ended = await w.host.settled(await turnEnds(w.host, w.f, 't1', { words: 'Done: the cart takes the discount off.' }));
  if (ended.errors?.length) throw Error(`agent.turn.after failed in the plugin: ${JSON.stringify(ended.errors)}`);
  await within(20_000, () => {
    const lines = spooledFor(w.home, w.f.session);
    return lines.some((l) => l.event === 'agent.turn.after') && lines.some((l) => l.payload?.request_id === request.id);
  });
  const held = spooled(w.home).map((l) => `${String(l.agent)} ${String(l.event)} seq ${String(l.seq)} id ${String(l.id)}`).join('; ') || 'nothing';

  await restartTheHub(w);
  const turnEnd = `the turn end t1 (agent.turn.after) paseo fired for Copilot session ${w.f.session} (paseo agent ${w.f.agent.id}) while the hub was stopped`;
  const first = await within(60_000, async () => stopsOf(await events(w.home), w)[0]);
  const whole = async (): Promise<string> => {
    const evs = (await events(w.home)).filter((e) => about(e, w.f.session) || e.kind.startsWith('spool.'));
    return `the record since: ${kinds(evs) || 'nothing'}; the spool held, before the hub started: ${held}; plugin errors ${JSON.stringify(w.host.errors()).slice(0, 600)}`;
  };
  expect(first, `${AC.spooled} ${turnEnd} must be recorded as the session's stop once the hub starts; ${await whole()}`).toBeDefined();

  const judged = await within(180_000, async () => verdictsOf(await events(w.home), claim)[0]);
  expect(judged, `${AC.spooled} ${turnEnd} ends the turn of ${claim}, so its stop is judged once the hub has it, as a spooled deep-hook stop is; ${await whole()}`).toBeDefined();

  const evs = await events(w.home);
  expect(stopsOf(evs, w).map(said), `${AC.spooled} ${turnEnd} is recorded once`).toHaveLength(1);
  expect(requestsOf(evs, w).map(said), `${AC.spooled} paseo's permission request ${request.id} to run npm test, sent while the hub was stopped, is recorded once`).toHaveLength(1);
  expect(verdictsOf(evs, claim).map(said), `${AC.spooled} the stop of ${turnEnd} is judged once`).toHaveLength(1);
}, 600_000);
