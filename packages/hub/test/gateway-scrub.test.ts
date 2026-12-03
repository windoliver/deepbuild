import { expect, it } from 'vitest';
import { scrubbedEvent } from '../src/gateway-streams.js';

it('a secret held under a secret-named field of an event is masked, and the event stays the same JSON shape', () => {
  const event = { kind: 'ask.created', log_pos: 7, data: { question: 'Ship it?', client_secret: 'plainvalue4028q', password: 'hunter2-4028' } };
  const out = scrubbedEvent(event, []) as { kind: string; log_pos: number; data: Record<string, string> };
  const text = JSON.stringify(out);
  expect(text).not.toContain('plainvalue4028q');
  expect(text).not.toContain('hunter2-4028');
  expect(out.kind).toBe('ask.created');
  expect(out.log_pos).toBe(7);
  expect(out.data.question).toBe('Ship it?');
});

it('a value the hub holds is masked wherever it sits in an event', () => {
  const held = 'held-value-4028-abcdef';
  const text = JSON.stringify(scrubbedEvent({ data: { note: `before ${held} after`, [held]: 1 } }, [held]));
  expect(text).not.toContain(held);
});
