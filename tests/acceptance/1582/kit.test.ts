import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, PROVIDERS, RECORDED, failures, overheard, postsToMessages, runKitOffline, shippedFill, type Provider } from './world.ts';

const recordedRun = (provider: Provider): string => {
  const file = join(RECORDED, `${provider}.json`);
  if (!existsSync(file)) throw Error(`no recorded run of ${provider}: ${file} is missing`);
  const text = readFileSync(file, 'utf8');
  JSON.parse(text);
  return text;
};

async function replayPasses(provider: Provider): Promise<void> {
  const { channel, route } = PROVIDERS[provider];
  expect(recordedRun(provider), `the recorded run of ${provider} holds the route the ${channel} channel calls, ${route}`).toContain(route);
  const fill = await shippedFill(channel);
  expect(fill.provider, `the shipped ${channel} channel declares its provider`).toBe(provider);
  const { report, reached } = await runKitOffline(fill);
  expect(reached, `the replay of ${provider}'s recorded run reaches no network`).toEqual([]);
  expect(report.verdict, `the shipped ${channel} channel passes channel@1's kit on ${provider}'s recorded run: ${failures(report).join(' | ')}`).toBe('PASS');
}

describe(`${AC[3]} A replay of the recorded run passes the kit with no phone, and a planted route name fails, naming it`, () => {
  it(`${AC[3]} the shipped paseo channel passes channel@1's kit on paseo's recorded run, with no phone and no network`, async () => {
    await replayPasses('paseo');
  });

  it(`${AC[3]} the paseo channel with its delivery route renamed fails the kit on paseo's recorded run, naming the planted route`, async () => {
    recordedRun('paseo');
    const { fill, heard } = overheard(await shippedFill('paseo'), { from: '/needs-you', to: '/needs-them' });
    const { report, reached } = await runKitOffline(fill);
    const planted = heard.filter((h) => h.path.startsWith('/needs-them'));
    expect(planted.length, `the planted fill called the planted route; it called ${heard.map((h) => `${h.method} ${h.path}`).join(', ') || 'nothing'}`).toBeGreaterThan(0);
    expect(planted.every((h) => h.status === 404 && !(h.body as { ack?: unknown } | null)?.ack), `the recorded run answers the planted route with 404 and no acknowledgement: ${JSON.stringify(planted.slice(0, 2))}`).toBe(true);
    expect(report.verdict, 'the planted route fails the kit').toBe('FAIL');
    const named = failures(report).filter((m) => m.includes(`${planted[0]!.method} /needs-them`) && /paseo/.test(m));
    expect(named.length, `a failing case names the planted route ${planted[0]!.method} /needs-them and paseo: ${failures(report).join(' | ')}`).toBeGreaterThan(0);
    expect(reached, 'the replay reaches no network').toEqual([]);
  });
});

describe(`${AC[6]} A replay of each recorded run passes channel@1's kit with no network; a planted channel that posts to \`/messages\` gets no acknowledgement from the recorded provider and is recorded stalled, naming the provider`, () => {
  for (const provider of ['slack', 'resend', 'twilio'] as const) {
    it(`${AC[6]} the shipped ${PROVIDERS[provider].channel} channel passes channel@1's kit on ${provider}'s recorded run with no network`, async () => {
      await replayPasses(provider);
    });
  }

  for (const provider of ['paseo', 'slack', 'resend', 'twilio'] as const) {
    it(`${AC[6]} a planted channel declaring ${provider} that posts to /messages gets no acknowledgement and fails as stalled, naming ${provider}`, async () => {
      recordedRun(provider);
      const { fill, heard } = overheard(postsToMessages(provider));
      const { report, reached } = await runKitOffline(fill);
      const posts = heard.filter((h) => h.method === 'POST' && h.path === '/messages');
      expect(posts.length, `the planted channel posted to /messages; it called ${heard.map((h) => `${h.method} ${h.path}`).join(', ') || 'nothing'}`).toBeGreaterThan(0);
      expect(posts.filter((h) => h.status !== 404 || (h.body as { ack?: unknown } | null)?.ack !== undefined), `${provider}'s recorded run gives POST /messages no acknowledgement: ${JSON.stringify(posts.slice(0, 2))}`).toEqual([]);
      expect(report.verdict, `the planted /messages channel fails channel@1's kit on ${provider}'s recorded run`).toBe('FAIL');
      const named = failures(report).filter((m) => /stalled/.test(m) && m.includes(provider) && m.includes('POST /messages'));
      expect(named.length, `a failing case says the send is recorded stalled, naming ${provider} and POST /messages: ${failures(report).join(' | ')}`).toBeGreaterThan(0);
      expect(reached, 'the replay reaches no network').toEqual([]);
    });
  }
});
