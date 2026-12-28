import { expect, test } from 'vitest';
import { codeRootWithoutLister, helpersUnder, LISTER } from './code-root.ts';

type Helpers = typeof import('../1332/helpers.ts');
type World = import('../1332/helpers.ts').World;
type Ev = import('../1332/helpers.ts').Ev;

const h = (await import(helpersUnder(codeRootWithoutLister()))) as Helpers;

const ISSUE = 100;
const SCOPE = 'work through #100 with Claude Code, one at a time';
const COMMAND = 'cargo build -p deep-js-list';
const MISSING = `no ${LISTER} is built under`;

interface Scene { w: World; approval: string; judged: Ev; settled: Ev | undefined }

const onIssue = (e: Ev): boolean => e.data?.issue === ISSUE;
const waitsOnYou = (e: Ev): boolean => e.data.word === 'needs you' || /\byou\b/i.test(String(e.data.waits_on ?? ''));

async function scene(): Promise<Scene> {
  const w = await h.World.open({ issues: [{}] });
  const asked = await w.run(SCOPE);
  expect(asked.code, `deep work "${SCOPE}" raises the run's one approval: ${h.shown(asked)}`).toBe(0);
  const { ask } = await w.approve(asked);
  const judged = await h.waitUntil(async () => (await w.events()).find((e) => e.kind === 'landing.made' && e.data.step === 'judged' && onIssue(e)), 30 * h.MIN, 2000);
  expect(judged, `the run's landing judges #${ISSUE}'s change (played agent starts: ${w.on(ISSUE).length})`).toBeDefined();
  const verdict = (await w.events()).find((e) => e.kind === 'verdict.made' && e.data.claim === judged!.data.claim);
  const reasons = JSON.stringify(verdict?.data.reasons ?? null);
  if (judged!.data.outcome !== 'BLOCKED' || !reasons.includes(MISSING)) {
    throw Error(`BLOCKED: the world's hub must judge #${ISSUE} BLOCKED on "${MISSING} …"; it judged ${judged!.data.outcome} with reasons ${reasons.slice(0, 600)}`);
  }
  const settled = await h.waitUntil(async () => (await w.events()).find((e) => e.kind === 'work.state' && onIssue(e) && e.log_pos > judged!.log_pos && waitsOnYou(e)), 20 * h.MIN, 2000);
  return { w, approval: ask, judged: judged!, settled };
}
let shared: Promise<Scene> | undefined;

const newestState = (events: readonly Ev[]): Ev | undefined => events.filter((e) => e.kind === 'work.state' && onIssue(e)).at(-1);

test(`#6061.b21e3c49 A work run whose landing reads BLOCKED because \`deep-js-list\` isn't built shows, in \`deep work show\` and the issue's newest \`work.state\`, the words \`${COMMAND}\``, async () => {
  const { w } = await (shared ??= scene());
  const state = newestState(await w.events());
  expect(JSON.stringify(state?.data ?? null), `#${ISSUE}'s newest work.state names the command to build the lister`).toContain(COMMAND);
  const shown = await w.show();
  const row = shown.rows.get(ISSUE);
  expect(row?.text ?? `no row: ${h.shown(shown.ran)}`, `deep work show's row for #${ISSUE} names the command to build the lister`).toContain(COMMAND);
}, 60 * 60_000);

test(`#6061.3f0b45d6 That run starts one attempt on the issue, not three, and raises at most one ask, which names the same command`, async () => {
  const { w, approval, settled } = await (shared ??= scene());
  const events = await w.events();
  const attempts = events.filter((e) => e.kind === 'work.attempt' && e.data.step === 'started' && onIssue(e));
  const tries = attempts.map((e) => `attempt ${e.data.attempt} at ${new Date(e.ts).toISOString()}`).join('; ');
  expect(settled, `the run leaves #${ISSUE} waiting on you once its landing is held (newest state: ${JSON.stringify(newestState(events)?.data ?? null)})`).toBeDefined();
  expect(attempts.length, `the run starts one attempt on #${ISSUE}, not one per send-back (${tries})`).toBe(1);
  expect(w.on(ISSUE).length, `one played agent starts on #${ISSUE}`).toBe(1);
  const asks = events.filter((e) => e.kind === 'ask.created' && `ask:${e.id}` !== approval && !String(e.data.proves ?? '').startsWith('doctor '));
  expect(asks.length, `at most one ask besides the approval: ${asks.map((e) => JSON.stringify(e.data).slice(0, 300)).join(' | ')}`).toBeLessThanOrEqual(1);
  for (const ask of asks) expect(JSON.stringify(ask.data), `the ask names the command to build the lister`).toContain(COMMAND);
}, 60 * 60_000);
