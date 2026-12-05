import { expect, it } from 'vitest';
import { draftFor, World } from '../1331/helpers.ts';
import { dropFromMain, onFirstMerge } from './forge.ts';
import { AC, crashHub, landFrom, own, restartHub, secondWorktree, watchStatusIn } from './helpers.ts';

const ADDED = 'docs/added-by-first.txt';

it(`${AC.crash} a hub killed right after the forge merged recovers on restart from landing.intent, reads main back equal to the judged tree and closes the issue once`, async () => {
  const w = await World.open({ drafts: [draftFor(100, [own(1)])] });
  const change = await w.change('first', { 'src/x1.ts': "export const v = 'one';\n" }, { body: 'Part of #100' });
  await w.judge();
  onFirstMerge(w.forge, { after: () => crashHub(w) });
  const crashed = await w.land();
  expect(w.forge.merges.map((m) => m.pr), `the forge merged PR #${change.pr} before the hub was killed; deep land said ${crashed.code}: ${crashed.stderr.slice(0, 400)}`).toEqual([change.pr]);
  await restartHub(w);
  const recovered = await w.land();
  const again = await w.land();

  expect(w.forge.issues.get(change.issue)!.state, `issue #${change.issue} closes once its landing is recovered after the restart; rounds said ${JSON.stringify(recovered.json)} then ${JSON.stringify(again.json)}`).toBe('closed');
  const intents = (await w.events()).filter((e) => (e.kind === 'landing.intent' || (e.kind === 'landing.made' && e.data.step === 'intent')) && Number(e.data.pr) === change.pr);
  expect(intents.length, `the record holds a landing.intent for PR #${change.pr} written before the forge merged it`).toBeGreaterThan(0);
  expect(w.forge.merges.map((m) => m.pr), `PR #${change.pr} lands once, never again after the restart`).toEqual([change.pr]);
  expect(recovered.json?.stopped ?? null, 'main read back equal to the judged tree stops nothing').toBeNull();
  expect((await w.verdictTrees()).has(await w.treeOf(await w.mainHead())), "main's tree is the one the verdict covered").toBe(true);
}, 30 * 60_000);

it(`${AC.crash} a hub killed right after a forge merge that lost a file reads main back on restart, names the file and pauses landings from every worktree of the repo`, async () => {
  const w = await World.open({ drafts: [draftFor(100, [own(1)]), draftFor(101, [own(2)])] });
  const first = await w.change('adds-a-file', { 'src/x1.ts': "export const v = 'one';\n", [ADDED]: 'added by the first landing\n' }, { body: 'Part of #100' });
  const second = await w.change('second', { 'src/x2.ts': "export const v = 'two';\n" }, { body: 'Part of #101' });
  await w.judge();
  onFirstMerge(w.forge, { after: async () => { await dropFromMain(w.forge, ADDED); await crashHub(w); } });
  await w.land();
  expect(w.forge.merges.map((m) => m.pr), `the forge merged PR #${first.pr} before the hub was killed`).toEqual([first.pr]);
  await restartHub(w);
  const other = await secondWorktree(w);

  const recovered = await w.land();
  const stopped = recovered.json?.stopped as { files?: string[] } | null | undefined;
  expect(stopped?.files ?? [], `the recovered read-back names ${ADDED}, which main lost; the round said ${JSON.stringify(recovered.json)}`).toContain(ADDED);
  const fromOther = await landFrom(w, other);
  expect(w.forge.pulls.get(second.pr)!.merged, `deep land from a second worktree of the repo must not land PR #${second.pr} on the red main; it said ${JSON.stringify(fromOther.json)}`).toBe(false);
  const status = await watchStatusIn(w, other);
  expect(status.code === 1 && /landings paused/.test(status.out), `main-watch status in a second worktree reads landings paused (exit 1); it printed exit ${status.code}: ${status.out.trim()}`).toBe(true);
}, 30 * 60_000);
