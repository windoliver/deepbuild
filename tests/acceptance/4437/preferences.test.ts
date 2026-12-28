import { describe, expect, it } from 'vitest';
import { HubLog, ID, MIN, Replica, draftOf, hits, plainReplica, readTable, useCleanup, type Plant } from './helpers.ts';

useCleanup();

const PREFERENCE_WORDS = ['settings', 'sound', 'theme', 'font', 'keys', 'shortcuts'];

async function shown(r: Replica, opener: string): Promise<string[]> {
  if (opener === 'cmd-,') await r.press('cmd-,');
  else { await r.press('cmd-k'); await r.type(opener); }
  const names = hits((await r.see()).snapshot).map((h) => h.name ?? '');
  await r.press('escape');
  return names;
}

async function preferenceEntries(...plants: Plant[]): Promise<{ entries: Map<string, string>; out: string[] }> {
  const actions = new Set(readTable().map((a) => a.name));
  const r = await plainReplica(...plants);
  try {
    const entries = new Map<string, string>();
    const out: string[] = [];
    const listed = (await shown(r, 'cmd-,')).filter((name) => !actions.has(name));
    if (!listed.length) out.push('⌘, opened ⌘K with no preference entry, so no preference can be chosen');
    for (const name of listed) entries.set(name, 'cmd-,');
    for (const word of PREFERENCE_WORDS) {
      const first = (await shown(r, word))[0];
      if (first && !actions.has(first) && !entries.has(first)) entries.set(first, word);
    }
    return { entries, out };
  } finally {
    await r.stop();
  }
}

async function chosenProblems(name: string, opener: string, plants: Plant[]): Promise<string[]> {
  const r = await plainReplica(...plants);
  try {
    const log = new HubLog(r);
    await log.since('the launch');
    if (opener === 'cmd-,') await r.press('cmd-,');
    else { await r.press('cmd-k'); await r.type(opener); }
    if (!hits((await r.see()).snapshot).some((h) => h.name === name)) return [`${opener === 'cmd-,' ? '⌘,' : `⌘K, "${opener}"`} no longer lists "${name}"`];
    const at = (await r.see()).address;
    await r.click({ role: 'list_box_option', name }, `a click on ⌘K's "${name}"`);
    await r.pass(300);
    const out = await log.since(`choosing the preference "${name}"`);
    if (opener !== 'cmd-,' && (await r.see()).address !== at) return out;
    const draft = draftOf((await r.see()).snapshot);
    if (typeof draft !== 'string' || !draft.trim()) out.push(`choosing the preference "${name}" from ${opener === 'cmd-,' ? '⌘,' : `⌘K, "${opener}"`} leaves the box's draft ${JSON.stringify(draft)}, with nothing to send`);
    return out;
  } finally {
    await r.stop();
  }
}

async function deadEnds(...plants: Plant[]): Promise<string[]> {
  const { entries, out } = await preferenceEntries(...plants);
  for (const [name, opener] of entries) out.push(...await chosenProblems(name, opener, plants));
  return out;
}

describe(`AC3 ${ID.draft} Zero entries in ⌘K produce an empty non-actionable box draft`, () => {
  it('AC3 every preference ⌘, or a preference word lists, chosen, drafts a change in the box and sends nothing', async () => {
    expect(await deadEnds()).toEqual([]);
  }, 30 * MIN);

  it('AC3 wrong program: an app keeping the Appearance and Keys entries (plant-dead-end-preferences) fails, naming them', async () => {
    const failures = (await deadEnds('plant-dead-end-preferences')).join('\n');
    expect(failures, 'the planted Appearance leaves the box empty').toMatch(/choosing the preference "Appearance" .* leaves the box's draft "", with nothing to send/);
    expect(failures, 'the planted Keys leaves the box empty').toMatch(/choosing the preference "Keys" .* leaves the box's draft "", with nothing to send/);
  }, 30 * MIN);
});
