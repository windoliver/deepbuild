import { afterAll, describe, expect, it } from 'vitest';
import {
  ADD_REPO, cleanup, deadEndsIn, DOCS, HOME, ID, KNOWN_LINK, MIN, nameOf, OPEN_PROJECT, pressSend, reachesBoxSay, recordLength,
  replicaAt, said, SHOP, typeInBox, UNKNOWN_LINK, valueOf, writesIn,
} from './helpers.ts';

afterAll(cleanup, 60_000);

async function knownLinkOpensItsProject(plant?: string): Promise<string[]> {
  const r = await replicaAt(DOCS, plant);
  const out: string[] = [];
  try {
    const before = await recordLength(r);
    await typeInBox(r, KNOWN_LINK);
    const verb = nameOf((await r.see()).snapshot, 'box-send');
    if (verb !== OPEN_PROJECT) out.push(`on ${DOCS}, the known repo link reads ${said(verb)} on the send control before sending, not "${OPEN_PROJECT}"`);
    await pressSend(r);
    const seen = await r.see();
    if (seen.address !== SHOP) out.push(`Send on the known repo link left the window on ${said(seen.address)}, not ${SHOP}`);
    out.push(...deadEndsIn(nameOf(seen.snapshot, 'box-said')));
    const after = await recordLength(r);
    if (after !== before) out.push(`Send on the known repo link grew the record from ${before} to ${after} events`);
    const { hub } = await r.close();
    for (const c of writesIn(hub ?? [])) out.push(`Send on the known repo link made the write ${c.method} ${said(c.params)}`);
    return out;
  } finally {
    await r.stop();
  }
}

async function unknownLinkSays1341(address: string, plant?: string): Promise<string[]> {
  const r = await replicaAt(address, plant);
  const out: string[] = [];
  try {
    const before = await recordLength(r);
    await typeInBox(r, UNKNOWN_LINK);
    const verb = nameOf((await r.see()).snapshot, 'box-send');
    if (verb !== ADD_REPO) out.push(`on ${address}, the unknown repo link reads ${said(verb)} on the send control before sending, not "${ADD_REPO}"`);
    await pressSend(r);
    const seen = await r.see();
    const line = nameOf(seen.snapshot, 'box-said');
    if (!line?.includes('#1341')) out.push(`on ${address}, Send on the unknown repo link answered ${said(line)} in box-said, not a line naming #1341`);
    out.push(...deadEndsIn(line));
    if (seen.address !== address) out.push(`on ${address}, Send on the unknown repo link moved the window to ${said(seen.address)}`);
    const kept = valueOf(seen.snapshot, 'box-draft');
    if (kept !== UNKNOWN_LINK) out.push(`on ${address}, after Send on the unknown repo link box-draft holds ${said(kept)}, not the link`);
    const after = await recordLength(r);
    if (after !== before) out.push(`on ${address}, Send on the unknown repo link grew the record from ${before} to ${after} events`);
    const { hub } = await r.close();
    for (const c of (hub ?? []).filter(reachesBoxSay)) out.push(`on ${address}, Send on the unknown repo link sent the link to box.say, the change and new-project route: ${said(c.params)}`);
    for (const c of writesIn(hub ?? []).filter((c) => !reachesBoxSay(c))) out.push(`on ${address}, Send on the unknown repo link made the write ${c.method} ${said(c.params)}`);
    return out;
  } finally {
    await r.stop();
  }
}

describe(`criterion 3 ${ID.routes} a repo link on a project page or with no page shown`, () => {
  it(`${ID.routes}: a link to a repo the hub knows reads "Open project", and Send opens that project's page and writes nothing`, async () => {
    expect(await knownLinkOpensItsProject()).toEqual([]);
  }, 20 * MIN);

  it(`${ID.routes}: a link to a repo the hub doesn't know reads "Add repo", and Send answers that starting from a link is #1341's, keeps the link and starts no brief`, async () => {
    expect([...(await unknownLinkSays1341(DOCS)), ...(await unknownLinkSays1341(HOME))]).toEqual([]);
  }, 20 * MIN);

  it(`${ID.routes} wrong program: a planted box that takes a repo link as a new project fails, naming the verb and the brief route`, async () => {
    const known = (await knownLinkOpensItsProject('link-as-new-project')).join('\n');
    expect(known).toMatch(/known repo link reads "New project" on the send control before sending, not "Open project"/);
    expect(known).toMatch(/made the write box\.say/);
    const unknown = (await unknownLinkSays1341(DOCS, 'link-as-new-project')).join('\n');
    expect(unknown).toMatch(/unknown repo link reads "New project" on the send control before sending, not "Add repo"/);
    expect(unknown).toMatch(/sent the link to box\.say, the change and new-project route/);
  }, 20 * MIN);
});
