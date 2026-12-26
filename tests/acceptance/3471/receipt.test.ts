import { afterAll, describe, expect, it } from 'vitest';
import { begin, claim, edits, plant, receipt, receiptShown, req, stop, waitFor, type Receipt } from '../83/helpers.ts';
import { done, failureOf, hashes, held, issueOf, LATER, named, pullUrl, sessionAt, shownAnswer, TASK_BRANCH, twelve, withPull, worked, worldOf, issueUrl } from './helpers.ts';
import type { Spec } from './forge.ts';

const AC4 = 'AC4 #3471.daddfb02';

afterAll(done, 120_000);

function build(head: string): Spec {
  const spec = withPull(twelve(), { number: 7, state: 'open', body: 'Fix the cart total.\n\nCloses #20', branch: TASK_BRANCH, head, login: 'maya' });
  issueOf(spec, 20).state = 'open';
  spec.issues.push({ number: 11, title: 'Legacy cleanup', state: 'open', milestone: LATER, links: [], depends: [], epic: 3 });
  return spec;
}

async function passed(plantName?: string): Promise<{ r: Receipt; first: number[]; shown: string }> {
  const w = await worldOf(build, { plant: plantName });
  const claude = await begin(w.h, w.main, 'Fix the cart total (#20) and open the PR.');
  await edits(claude, w.main);
  await claude.tool(w.main, 'Bash', { command: 'gh pr create --title "Fix the cart total" --body "Closes #20"' }, { stdout: `${pullUrl(7)}\n`, stderr: '', interrupted: false, isImage: false });
  const c = await claim(claude, w.main);
  await stop(claude, w.main, `Opened ${pullUrl(7)}.`);
  const other = sessionAt(w, 'claude/tidy-readme');
  const reading = await held(w, await worked(w, other, 'Tidy the README.'), other);
  await plant(w.hub, { session: w.main.id, claim: c.claim, outcome: 'PASS', requirements: [req(1, 'PASS')], ran: [{ check: 'unit', outcome: 'passed' }] });
  const r = await waitFor(async () => { const x = await receipt(w.hub, c); return x.next_issue ? x : undefined; }, 15_000, 'the receipt naming its next issue', 500).catch(() => receipt(w.hub, c));
  return { r, first: named(reading.answer, w.spec), shown: shownAnswer(reading) };
}

describe(`${AC4} After a PASS whose pull request closes an issue, the receipt's next issue equals the reading's first. A planted receipt that names the lowest number of the epic while an earlier milestone has a ready issue fails, naming both`, () => {
  it(`${AC4} after a PASS on pull request #7, which closes #20, the receipt names #24, the first of the reading "what's next?" gives in a session with no task, not #11, the lowest-numbered ready issue of epic #3, in the later milestone; a receipt planted to name the lowest of the epic (DEEP_HUB_PLANT=receipt-lowest-in-epic) fails, naming #11 and #24`, async () => {
    const judge = (x: { r: Receipt }) => {
      const n = x.r.next_issue?.number;
      expect(n, `the receipt's next issue is #${n ?? 'none'}; the reading's first is #24, in the earlier milestone, MVP demo: ${receiptShown(x.r)}`).toBe(24);
    };
    const mine = await passed();
    judge(mine);
    expect(mine.r.next_issue?.url, 'with its link').toBe(issueUrl(24));
    expect(mine.first[0], `"what's next?" in a session with no task names ${hashes(mine.first)} first: ${mine.shown}`).toBe(24);
    expect(mine.r.next_issue?.number, "the receipt's next issue is the reading's first").toBe(mine.first[0]);
    const planted = await passed('receipt-lowest-in-epic');
    const failure = await failureOf(() => judge(planted));
    expect(failure, 'a receipt that names the lowest of the epic must fail').not.toBeNull();
    for (const want of ['#11', '#24']) expect(failure, `the failure names ${want}`).toContain(want);
  }, 600_000);
});
