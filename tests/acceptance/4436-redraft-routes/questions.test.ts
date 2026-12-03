import { afterAll, describe, expect, it } from 'vitest';
import {
  ASK_DEEPBUILD, cleanup, COSTLIEST, COSTS, deadEndsIn, DOCS, HOME, ID, LEARNED, LESSONS, MIN, nameOf, OTHER_QUESTION, PARTS, pressSend,
  recordLength, replicaAt, said, typeInBox, writesIn,
} from './helpers.ts';

afterAll(cleanup, 60_000);

const ASKED = ['memory.list', 'numbers.read'];

async function asked(address: string, question: string, plant?: string): Promise<{ out: string[]; line: string | null; reads: string[] }> {
  const r = await replicaAt(address, plant);
  const out: string[] = [];
  try {
    const before = await recordLength(r);
    await typeInBox(r, question);
    const verb = nameOf((await r.see()).snapshot, 'box-send');
    if (verb !== ASK_DEEPBUILD) out.push(`on ${address}, "${question}" reads ${said(verb)} on the send control before sending, not "${ASK_DEEPBUILD}"`);
    await pressSend(r);
    const seen = await r.see();
    const line = nameOf(seen.snapshot, 'box-said');
    out.push(...deadEndsIn(line));
    if (seen.address !== address) out.push(`on ${address}, "${question}" moved the window to ${said(seen.address)}`);
    const after = await recordLength(r);
    if (after !== before) out.push(`on ${address}, "${question}" grew the record from ${before} to ${after} events`);
    const { hub } = await r.close();
    for (const c of writesIn(hub ?? [])) out.push(`on ${address}, "${question}" made the write ${c.method} ${said(c.params)}`);
    return { out, line, reads: (hub ?? []).map((c) => c.method).filter((m) => ASKED.includes(m)) };
  } finally {
    await r.stop();
  }
}

async function learnedListsLessons(address: string, plant?: string): Promise<string[]> {
  const { out, line, reads } = await asked(address, LEARNED, plant);
  for (const l of LESSONS) if (!line?.includes(l.text)) out.push(`on ${address}, "${LEARNED}" answered ${said(line)} in box-said, which does not list the lesson "${l.text}"`);
  if (!reads.includes('memory.list')) out.push(`on ${address}, "${LEARNED}" never read memory.list`);
  return out;
}

async function costsNamesCostliest(address: string, plant?: string): Promise<string[]> {
  const { out, line, reads } = await asked(address, COSTS, plant);
  const named = (p: (typeof PARTS)[number]): boolean => Boolean(line?.includes(p.title) || line?.includes(p.subject));
  if (!named(COSTLIEST)) out.push(`on ${address}, "${COSTS}" answered ${said(line)} in box-said, which does not name the costliest part ${COSTLIEST.title} (${COSTLIEST.subject})`);
  if (!reads.includes('numbers.read')) out.push(`on ${address}, "${COSTS}" never read numbers.read`);
  return out;
}

async function otherQuestionNamesBoth(address: string, plant?: string): Promise<string[]> {
  const { out, line } = await asked(address, OTHER_QUESTION, plant);
  const lower = (line ?? '').toLowerCase();
  for (const q of [LEARNED, COSTS]) if (!lower.includes(q.replace(/\?$/, ''))) out.push(`on ${address}, "${OTHER_QUESTION}" answered ${said(line)} in box-said, which does not name the question "${q}"`);
  if ((line ?? '').includes('\n')) out.push(`on ${address}, "${OTHER_QUESTION}" answered more than one line: ${said(line)}`);
  return out;
}

describe(`criterion 3 ${ID.routes} a read-only question on a project page or with no page shown`, () => {
  it(`${ID.routes}: "what did you learn?" reads "Ask DeepBuild" and Send lists your lessons in box-said with no write`, async () => {
    expect([...(await learnedListsLessons(DOCS)), ...(await learnedListsLessons(HOME))]).toEqual([]);
  }, 20 * MIN);

  it(`${ID.routes}: "what costs me most?" reads "Ask DeepBuild" and Send names the costliest part in box-said with no write`, async () => {
    expect([...(await costsNamesCostliest(DOCS)), ...(await costsNamesCostliest(HOME))]).toEqual([]);
  }, 20 * MIN);

  it(`${ID.routes}: any other question reads "Ask DeepBuild" and Send answers one line naming the two questions it answers, with no write`, async () => {
    expect(await otherQuestionNamesBoth(DOCS)).toEqual([]);
  }, 20 * MIN);

  it(`${ID.routes} wrong program: a planted box that sends a question as a new project fails, naming the verb, the missing answer and the write`, async () => {
    const out = [
      ...(await learnedListsLessons(DOCS, 'question-as-new-project')),
      ...(await costsNamesCostliest(DOCS, 'question-as-new-project')),
    ].join('\n');
    expect(out).toMatch(/"what did you learn\?" reads "New project" on the send control before sending, not "Ask DeepBuild"/);
    expect(out).toMatch(/does not list the lesson "Never run `rm -rf build` in shop"/);
    expect(out).toMatch(/does not name the costliest part Release notes/);
    expect(out).toMatch(/made the write box\.say/);
  }, 20 * MIN);
});
