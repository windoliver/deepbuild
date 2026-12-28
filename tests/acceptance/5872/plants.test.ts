import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AC, UNIT, asRoot, buildRelease, cleanup, freshHost, openWorld, redact, type Judged, type Plant, type Release } from './helpers.ts';
import { claimOf, judgeInstalled, judgeKey, relayCheck, setUpRelay, type SetUp } from './judges.ts';

interface Planted { s: SetUp; claim: Judged }
let release: Release;
const planted = new Map<Plant, Promise<Planted>>();
async function setUpPlanted(plant: Plant): Promise<Planted> {
  const h = await freshHost();
  const w = await openWorld({ block: h.block, ca: h.certs.ca, relay: release.dir, plant });
  const s = await setUpRelay(w, h);
  if (!s.command.stdout.includes('ask:')) throw Error(`the planted set-up ${plant} never ran: ${s.failures.join('; ')}`);
  return { s, claim: await claimOf(w, relayCheck(w, h), `Set up a relay on ${w.alias}, reached at ${h.name}, and show me it is done.`, `The relay on ${w.alias} is set up.`) };
}
beforeAll(async () => {
  release = buildRelease();
  for (const plant of ['relay-binds-localhost', 'relay-not-enabled', 'relay-copies-key-back'] as const) planted.set(plant, setUpPlanted(plant));
  await Promise.allSettled(planted.values());
}, 3_600_000);
afterAll(cleanup, 600_000);

describe(AC.installed, () => {
  test('the planted set-up that leaves the relay bound to localhost fails, naming the refused connection', async () => {
    const { s, claim } = await planted.get('relay-binds-localhost')!;
    const found = await judgeInstalled(s, release);
    expect(found.filter((f) => f.startsWith('the relay suite against')), `the judge of a set-up relay fails this one: ${JSON.stringify(found)}`).not.toEqual([]);
    expect(claim.outcome, claim.words).toBe('FAIL');
    expect(claim.words).toMatch(/refused/i);
    expect(claim.words).toContain(`${s.h.name}:${s.port}`);
  }, 900_000);
});

describe(AC.restart, () => {
  test('the planted unit that is not enabled at boot fails the boot check, naming the unit', async () => {
    const { s, claim } = await planted.get('relay-not-enabled')!;
    expect((await asRoot(s.h, `systemctl is-enabled ${UNIT}`)).stdout.trim()).not.toBe('enabled');
    expect(claim.outcome, claim.words).toBe('FAIL');
    expect(claim.words).toContain(UNIT);
    expect(claim.words).toMatch(/\bboot\b/i);
  }, 300_000);
});

describe(AC.key, () => {
  test('the planted set-up that copies the key back fails the scan, naming the file', async () => {
    const { s, claim } = await planted.get('relay-copies-key-back')!;
    const copies = (await judgeKey(s)).flatMap((f) => /^the certificate's private key is on your desktop, in (.*)$/.exec(f)?.[1] ?? []);
    const named = copies.map((path) => path.split('/').at(-1)!).filter((file) => redact(claim.words).includes(file));
    expect(copies).not.toEqual([]);
    expect(claim.outcome, claim.words).toBe('FAIL');
    expect(named, `the claim names none of ${copies.join(', ')}: ${claim.words}`).not.toEqual([]);
  }, 300_000);
});
