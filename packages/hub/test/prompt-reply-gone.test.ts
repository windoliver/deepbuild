import { expect, it } from 'vitest';
import { AnswerDelivery } from '../src/answer-delivery.js';

type AnswerDeliveryOptions = ConstructorParameters<typeof AnswerDelivery>[0];

function delivery() {
  const clock = { now: Date.UTC(2026, 10, 23, 12) };
  const d = new AnswerDelivery({ services: { now: () => clock.now } } as unknown as AnswerDeliveryOptions);
  return { d, clock };
}

it('#3305 a reply reported gone after it was built gives its continues and notices back, ahead of newer ones, once', () => {
  const { d } = delivery();
  d.inPromptReply('hook-1', 's1', ['continue A'], ['notice A'], false);
  const r = d.routesOf('s1');
  expect(r.later, 'a reply not reported gone gives nothing back').toEqual([]);
  r.later.push('continue B');
  d.notice('s1', '', 'notice B');
  d.promptReplyGone('hook-1');
  expect(r.later).toEqual(['continue A', 'continue B']);
  expect(r.notices).toEqual(['notice A', 'notice B']);
  d.promptReplyGone('hook-1');
  expect(r.later, 'a second report of the same hook gives nothing back again').toEqual(['continue A', 'continue B']);
  expect(r.notices).toEqual(['notice A', 'notice B']);
});

it('#3305 a reply its hook was reported gone for while it was built gives its continues and notices back at once', () => {
  const { d } = delivery();
  d.inPromptReply('hook-1', 's1', ['continue A'], ['notice A'], true);
  const r = d.routesOf('s1');
  expect(r.later).toEqual(['continue A']);
  expect(r.notices).toEqual(['notice A']);
  d.promptReplyGone('hook-1');
  expect(r.later, 'given back once').toEqual(['continue A']);
});

it('#3305 a reply is kept for 60 s: a hook reported gone later than that gives nothing back', () => {
  const { d, clock } = delivery();
  d.inPromptReply('hook-1', 's1', ['continue A'], [], false);
  clock.now += 60_001;
  d.inPromptReply('hook-2', 's1', [], [], false);
  d.promptReplyGone('hook-1');
  expect(d.routesOf('s1').later).toEqual([]);
});
