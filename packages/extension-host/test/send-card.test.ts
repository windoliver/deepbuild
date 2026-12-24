import { expect, it } from 'vitest';
import { Sends } from '../src/sends.js';

const week = { kind: 'email', key: 'week-51', to: ['you@example.invalid'], host: 'mail.example.invalid', path: '/send', subject: 'Your week:\n3 changes landed', body: 'The cart, the receipt and the search.' };
const sentFor = { piece: 'acme/digest', hosts: [week.host], schedule: null, run: null, call: null, until: 0, ended: () => false, grantStillValid: async () => null, ungranted: async () => undefined };
const sendsWith = (raise: (question: string) => Promise<string>): Sends => new Sends({
  record: { raw: async (query: string) => (query.includes('FROM asks') ? [{ status: 'defaulted', decision: 'deny' }] : []), append: async () => undefined },
  now: Date.now, rules: () => ({}), asks: { raise: async (_who: unknown, _source: string, ask: { question: string }) => raise(ask.question) },
} as unknown as ConstructorParameters<typeof Sends>[0]);

it('a send you have no rule for asks with what it says, and names no rule', async () => {
  const questions: string[] = [];
  const sends = sendsWith(async (question) => { questions.push(question); throw Error('asked'); });
  await expect(sends.send(week, sentFor)).rejects.toThrow('asked');
  expect(questions).toEqual(['Let acme/digest send email week-51 to you@example.invalid? It says: “Your week: 3 changes landed”.']);
});

it('a send nobody answered for in time is refused as closed without a yes, not as your no', async () => {
  const sends = sendsWith(async () => 'ask:01K74G0A1B2C3D4E5F6G7H8J9K');
  await expect(sends.send(week, sentFor)).rejects.toThrow("deep.send: week-51 wasn't sent: ask:01K74G0A1B2C3D4E5F6G7H8J9K closed without a yes");
});
