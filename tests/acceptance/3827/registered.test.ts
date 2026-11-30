import assert from 'node:assert/strict';
import { it } from 'vitest';
import { C3, C6, differences, echo, ECHOED, listing, openHub, pitch, processesOf, QUIET, SCORE, shared, sleeps, startsOf, tallied, tallyOf, text, type Listing } from './helpers.ts';

const BOTH = [QUIET, SCORE];
const ROUNDS = 10;
const world = shared(async () => {
  const hub = await openHub(['jobs/score'], true);
  return { hub, listed: await listing(hub) };
});

function registered(listed: Listing): void {
  const held = [
    listed.loaded.length === 2,
    listed.checks.includes(`ext.quiet.report of ${QUIET}`) && listed.checks.includes(`score.render.pitch of ${SCORE}`),
    listed.actions.some((row) => row.startsWith(`ext.quiet.echo of ${QUIET}@`) && row.endsWith('offered')),
    listed.hooks.includes('session.start'),
    listed.jobs.includes(`score.render of ${SCORE}`) && listed.jobs.some((row) => row.startsWith('score.render on ')),
  ];
  assert.ok(held.every(Boolean), `as loaded the hub lists what ${BOTH.join(' and ')} registered, two check kinds, an action, a handler's event kind, a job kind and its tool, and it lists ${text(listed)}`);
}

it(`${C3} ${C6} what a sleeping package registered stays listed while it sleeps`, async () => {
  const { hub, listed } = await world();
  registered(listed);
  await sleeps(hub, BOTH);
  const changed = differences(listed, await listing(hub));
  assert.deepEqual(changed, [], `while ${BOTH.join(' and ')} sleep the hub no longer lists what they registered as it did while they ran: ${changed.join('; ')}`);
  const woken = BOTH.filter((id) => processesOf(hub, id).length > 0);
  assert.deepEqual(woken, [], `reading the hub's lists started ${woken.join(' and ')}: a list is read from what the host keeps, not from the package`);
}, 300_000);

it(`${C3} the lifecycle tally of #1788 counts what a sleeping package registered as held`, async () => {
  const { hub } = await world();
  const tally = tallyOf(hub);
  await echo(hub);
  await pitch(hub);
  const running = await tally();
  for (const id of BOTH) assert.ok(tallied(running, id, false).some(([, count]) => count > 0), `#1788's tally counts nothing ${id} holds while it runs: ${text([...running])}`);
  await sleeps(hub, BOTH);
  const asleep = await tally();
  for (const id of BOTH) {
    assert.deepEqual(tallied(asleep, id, false), tallied(running, id, false), `while ${id} sleeps #1788's tally no longer counts what it registered as it did while it ran`);
    const processes = tallied(asleep, id, true).filter(([, count]) => count !== 0);
    assert.deepEqual(processes, [], `while ${id} sleeps #1788's tally counts a process under it: ${text(processes)}`);
  }
}, 300_000);

it(`${C3} nothing is registered twice after ten sleeps and starts`, async () => {
  const { hub, listed } = await world();
  registered(listed);
  const before = new Map(BOTH.map((id) => [id, startsOf(hub, id).length]));
  for (let round = 1; round <= ROUNDS; round++) {
    await sleeps(hub, BOTH);
    const echoed = text(await echo(hub));
    assert.equal(echoed, text(ECHOED), `at start ${round} of ${ROUNDS} ${QUIET} answers its action ext.quiet.echo with ${echoed}`);
    const judged = await pitch(hub);
    assert.ok(judged.outcome === 'failed' && judged.testsRun === 1, `at start ${round} of ${ROUNDS} ${SCORE}'s check kind score.render.pitch, given no stem, answers ${text(judged)}, not its own runner's failed run of one test`);
  }
  const changed = differences(listed, await listing(hub));
  assert.deepEqual(changed, [], `after ${ROUNDS} sleeps and starts the hub lists other than what ${BOTH.join(' and ')} registered once: ${changed.join('; ')}`);
  for (const id of BOTH) {
    const started = startsOf(hub, id).length - before.get(id)!;
    const running = processesOf(hub, id).length;
    assert.ok(started === ROUNDS && running === 1, `over ${ROUNDS} sleeps and starts ${started} processes of ${id} were started and ${running} run now: each start is one process`);
  }
}, 600_000);
