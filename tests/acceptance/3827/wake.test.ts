import assert from 'node:assert/strict';
import { it } from 'vitest';
import { C2, deliver, echo, ECHOED, job, openHub, processesOf, QUIET, SCORE, shared, sleeps, startsOf, text, told, type Hub, type Job } from './helpers.ts';

const world = shared(async () => {
  const hub = await openHub(['jobs/score'], true);
  const echoed = text(await echo(hub));
  await deliver(hub);
  const heard = text((await told(hub)).heard);
  const made = text(await job(hub));
  return { hub, never: { echoed, heard, made } };
});

function startedOne(hub: Hub, id: string, before: number, by: string): number {
  const started = startsOf(hub, id).slice(before);
  const running = processesOf(hub, id);
  assert.ok(started.length === 1 && running.length === 1 && running[0] === started[0]!.pid, `${by} for the sleeping ${id} started ${started.length} processes of it, and ${running.length} run now: it starts the package's one process`);
  return started[0]!.pid;
}

it(`${C2} a call for a sleeping package starts it and is answered with the bytes the package gave before it ever slept`, async () => {
  const { hub, never } = await world();
  assert.equal(never.echoed, text(ECHOED), `before it ever slept ${QUIET} answers its action ext.quiet.echo with ${never.echoed}`);
  await sleeps(hub, [QUIET]);
  const before = startsOf(hub, QUIET).length;
  const answer = text(await echo(hub));
  assert.equal(answer, never.echoed, `a call of ext.quiet.echo for the sleeping ${QUIET} is answered ${answer}, and before the package ever slept the same call was answered ${never.echoed}`);
  startedOne(hub, QUIET, before, 'a call');
}, 300_000);

it(`${C2} a delivery for a sleeping package starts it and reaches its handler with the bytes it got before it ever slept`, async () => {
  const { hub, never } = await world();
  assert.equal((JSON.parse(never.heard) as unknown[]).length, 1, `before it ever slept ${QUIET}'s handler heard the one session.start delivered to it as ${never.heard}`);
  await sleeps(hub, [QUIET]);
  const before = startsOf(hub, QUIET).length;
  await deliver(hub);
  const pid = startedOne(hub, QUIET, before, 'a delivery');
  const report = await told(hub);
  assert.equal(report.pid, pid, `the delivery started pid ${pid} for ${QUIET}, and pid ${report.pid} answers for it afterwards`);
  assert.equal(text(report.heard), never.heard, `the handler of the sleeping ${QUIET} heard ${text(report.heard)} of the one event delivered to it, and before the package ever slept it heard ${never.heard}`);
}, 300_000);

it(`${C2} a job for a sleeping package starts it and is answered with the outputs and the output check's result it gave before it ever slept`, async () => {
  const { hub, never } = await world();
  const first = JSON.parse(never.made) as Job;
  assert.ok(first.check.outcome === 'passed' && Object.keys(first.outputs).length > 0, `before it ever slept ${SCORE}'s job score.render gives ${never.made}`);
  await sleeps(hub, [SCORE]);
  const before = startsOf(hub, SCORE).length;
  const again = text(await job(hub));
  assert.equal(again, never.made, `a score.render job for the sleeping ${SCORE} gives ${again}, and before the package ever slept the same job gave ${never.made}`);
  startedOne(hub, SCORE, before, 'a job');
}, 300_000);
