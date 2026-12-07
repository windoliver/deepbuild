import { expect, it } from 'vitest';
import { git } from '../1331/forge.ts';
import { draftFor, World } from '../1331/helpers.ts';
import { onFirstMerge, pushToMain } from './forge.ts';
import { AC, own } from './helpers.ts';

it(`${AC.moved} main moved by another push between judgement and merge: the lander's merge never puts an unjudged tree on main, and the change is judged again on the new main`, async () => {
  const w = await World.open({ drafts: [draftFor(100, [own(1)])] });
  const change = await w.change('first', { 'src/x1.ts': "export const v = 'one';\n" });
  await w.judge();
  let moved = '';
  onFirstMerge(w.forge, { before: async () => { moved = await pushToMain(w.forge, 'docs/moved.txt', 'pushed by someone else\n'); } });
  const first = await w.land();
  const afterFirst = await w.mainHead();
  const second = await w.land();
  expect(moved, 'the forge moved main when the lander first asked it to merge').not.toBe('');

  const judgedTrees = await w.verdictTrees();
  const line = await w.landings();
  const unjudged: string[] = [];
  for (const commit of line) if (commit !== moved && !judgedTrees.has(await w.treeOf(commit))) unjudged.push(commit);
  expect(unjudged, `main must hold only trees a verdict covered (or the other push ${moved}); it holds ${unjudged.join(', ')} with no verdict on their trees. Rounds: ${JSON.stringify(first.json)} then ${JSON.stringify(second.json)}`).toEqual([]);
  expect(afterFirst === moved || judgedTrees.has(await w.treeOf(afterFirst)), `the refused merge leaves main at ${moved}; after the first round it is ${afterFirst}`).toBe(true);

  const parents = await Promise.all([...judgedTrees.values()].map(async (sha) => (await git(w.forge.bareRepo, ['rev-parse', `${sha}^1`])).out));
  expect(parents, `PR #${change.pr} must be judged again on its merge with the new main ${moved}; verdicts sit on merges with ${parents.join(', ')}`).toContain(moved);
}, 30 * 60_000);
