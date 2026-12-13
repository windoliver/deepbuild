import { afterAll, describe, expect, it } from 'vitest';
import {
  calmWhileDown, CART, cleanup, drawnStrings, emptyLine, FAILING, ID, launched, leaks, MIN, openOn, PLANT, RECORD, said, seeAll, SHOP, TASTE, TASTE_OPTION,
  type Replica, type Snapshot,
} from './helpers.ts';

afterAll(() => cleanup(), MIN);

const FIXTURE = { from: 'fixture', fixture: RECORD, center: 'deepbuild/needs-you' };

async function looked<T>(launch: Record<string, unknown>, plant: string | undefined, steps: (r: Replica) => Promise<T>): Promise<T> {
  const r = await launched(launch, plant);
  try {
    return await steps(r);
  } finally {
    await r.stop();
  }
}

async function failedWrite(r: Replica, state: string, method: string, write: () => Promise<unknown>, typed: string): Promise<string[]> {
  const before = await seeAll(r);
  const shown = new Set(drawnStrings(before.snapshot).map((x) => x.text));
  await write();
  await r.wait(1000);
  const after = await seeAll(r);
  const out = leaks(after.snapshot, state);
  const sent = after.hub.slice(before.hub.length).filter((c) => c.method === method);
  if (!sent.length) out.push(`${state}: the app sent the hub no ${method}`);
  else if (!sent.some((c) => c.error)) out.push(`${state}: the failing hub took ${method} with no error: ${said(sent)}`);
  const fresh = drawnStrings(after.snapshot).filter((x) => !shown.has(x.text) && (!typed || (!x.text.includes(typed) && !typed.includes(x.text))));
  if (!fresh.length) out.push(`${state}: after the failed ${method} the window draws nothing new: the failure is silent`);
  return out;
}

async function typedAndSent(r: Replica, words: string): Promise<void> {
  await r.type({ id: 'box-draft' }, words);
  await r.wait(300);
  await r.click({ id: 'box-send' }, "a click on the box's send control");
}

async function hubDownFailures(plant?: string): Promise<string[]> {
  return looked(FIXTURE, plant, async (r) => {
    await r.wait(1000);
    await r.hub('stopped');
    await r.wait(3000);
    const out: string[] = [];
    for (const address of [SHOP, CART, TASTE]) {
      const s = await openOn(r, address);
      out.push(...leaks(s, `hub-down on ${address}`), ...calmWhileDown(s, `with the hub down on ${address}`));
    }
    return out;
  });
}

async function hubErrorFailures(plant?: string): Promise<string[]> {
  return looked(FIXTURE, plant, async (r) => {
    try {
      await r.must(`the hub ${FAILING}`, { call: 'hub', hub: { state: FAILING } });
    } catch (error) {
      return [`the replica's hub door takes no "${FAILING}" state, a hub whose writes fail with a broken pipe (README, Pinned 3): ${(error as Error).message}`];
    }
    const out: string[] = [];
    await openOn(r, TASTE);
    out.push(...await failedWrite(r, `hub-error answering ${TASTE}`, 'ask.answer', () => r.click({ id: TASTE_OPTION }), ''));
    await openOn(r, SHOP);
    const asked = 'tidy the cart page';
    out.push(...await failedWrite(r, `hub-error sending the box on ${SHOP}`, 'box.say', () => typedAndSent(r, asked), asked));
    await openOn(r, CART);
    const note = 'keep the old header';
    out.push(...await failedWrite(r, `hub-error steering ${CART}`, 'session.note', () => typedAndSent(r, note), note));
    return out;
  });
}

async function scanFailures(plant?: string): Promise<string[]> {
  const firstLaunch = await looked({ from: 'empty', setup: 'unfinished' }, plant, async (r) => { await r.wait(500); return leaks((await seeAll(r)).snapshot, 'first-launch'); });
  const empty = await looked({ from: 'empty' }, plant, async (r) => { await r.wait(1000); return leaks((await seeAll(r)).snapshot, 'empty'); });
  const pages = await looked(FIXTURE, plant, async (r) => {
    await r.wait(1000);
    const out: string[] = [];
    for (const [state, address] of [['ask', TASTE], ['session', CART], ['project', SHOP]] as const) out.push(...leaks(await openOn(r, address), `${state} (${address})`));
    return out;
  });
  return [...firstLaunch, ...empty, ...pages, ...await hubDownFailures(plant), ...await hubErrorFailures(plant)];
}

async function emptiesFailures(plant?: string): Promise<string[]> {
  const take = (launch: Record<string, unknown>, steps: (r: Replica) => Promise<void>): Promise<Snapshot> => looked(launch, plant, async (r) => { await steps(r); return (await seeAll(r)).snapshot; });
  const nothing = await take({ from: 'empty' }, async (r) => { await r.wait(1000); });
  const reading = await take({ from: 'empty', hub: 'slow' }, async (r) => { await r.wait(200); });
  const down = await take({ from: 'empty' }, async (r) => { await r.wait(1000); await r.hub('stopped'); await r.wait(3000); });
  const named = [['nothing needs you', nothing], ['reading', reading], ['the hub not answering', down]] as const;
  const lines = named.map(([which, s]) => [which, emptyLine(s)] as const);
  const missing = lines.filter(([, e]) => !e).map(([which]) => `${which}: the page has no empty line (a node with id "empty")`);
  if (missing.length) return missing;
  const out: string[] = [];
  const got = lines.map(([which, e]) => [which, e!] as const);
  for (let i = 0; i < got.length; i++) {
    for (let j = i + 1; j < got.length; j++) {
      const [[a, x], [b, y]] = [got[i]!, got[j]!];
      if (x.name === y.name) out.push(`${a} and ${b} have the same accessible label: ${said(x.name)}`);
      if (x.drawn === y.drawn) out.push(`${a} and ${b} draw the same words: ${said(x.drawn)}`);
      if (x.mark === y.mark) out.push(`${a} and ${b} carry the same mark: ${said(x.mark)}`);
    }
  }
  if (got[0]![1].mark !== 'idle') out.push(`nothing needs you doesn't read calm: its mark is ${said(got[0]![1].mark)}, not idle`);
  for (const [which, e] of got.slice(1)) if (e.mark === 'idle') out.push(`${which} reads calm (its mark is idle)`);
  return out;
}

let scanned: Promise<string[]> | undefined;
const cleanScan = (): Promise<string[]> => (scanned ??= scanFailures());
let empties: Promise<string[]> | undefined;
const cleanEmpties = (): Promise<string[]> => (empties ??= emptiesFailures());

describe(`AC2 ${ID.scan} A deep-replica scan finds no raw ULID, SHA-256 or Rust Debug error token, and three distinct empties`, () => {
  it('AC2 across first-launch, empty, hub-down, ask, session, project and hub-error states the window draws 0 raw ULIDs, 0 raw SHA-256 strings and 0 Rust Debug error tokens, a hub outage never reads calm, and each failed write says so', async () => {
    const failures = await cleanScan();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MIN);

  it('AC2 nothing needs you, reading and the hub not answering differ in accessible label, drawn words and mark, and only the first reads calm', async () => {
    const failures = await cleanEmpties();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MIN);

  it(`AC2 wrong program: a view that draws a failed write's debug form (${PLANT.debugForm}), Io(Os { code: 32 … }), fails the scan`, async () => {
    const before = await cleanScan();
    expect(before, `the clean scan already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await hubErrorFailures(PLANT.debugForm);
    expect(planted.filter((f) => /Rust Debug error token: .*Io\(Os \{ code: 32/.test(f)), `the planted ${PLANT.debugForm} view wasn't caught drawing Io(Os { code: 32 … }): ${planted.join('\n')}`).not.toEqual([]);
  }, 30 * MIN);

  it(`AC2 wrong program: a stage that draws the calm empty while the hub is down (${PLANT.calmWhileDown}) fails the scan and the empties`, async () => {
    const before = [...await cleanScan(), ...await cleanEmpties()];
    expect(before, `the clean runs already fail, so the plant can't be told from them: ${before.join('\n')}`).toEqual([]);
    const down = await hubDownFailures(PLANT.calmWhileDown);
    expect(down.filter((f) => /reads calm|doesn't say "The hub isn't answering"/.test(f)), `the planted ${PLANT.calmWhileDown} stage wasn't caught reading calm with the hub down: ${down.join('\n')}`).not.toEqual([]);
    const alike = await emptiesFailures(PLANT.calmWhileDown);
    expect(alike.filter((f) => /the hub not answering/.test(f)), `the planted ${PLANT.calmWhileDown} stage's empties weren't caught alike: ${alike.join('\n')}`).not.toEqual([]);
  }, 30 * MIN);
});
