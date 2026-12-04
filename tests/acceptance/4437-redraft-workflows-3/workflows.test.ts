import { describe, expect, it } from 'vitest';
import { judge, launch, MIN, perform, shapeProblems, useCleanup, type Replica, type Run, type Workflow } from './helpers.ts';
import { ANSWER_FIRST, ANSWER_FROM_LIST, CHANGE_PREFERENCE, OPEN_PAGE, OPEN_PLUGIN_PAGE, RUN_COMMAND, STEER_SESSION } from './workflows.ts';

useCleanup();

async function runEach(workflows: readonly Workflow[], o: { plant?: string; board?: boolean } = {}): Promise<Run[]> {
  const runs: Run[] = [];
  for (const w of workflows) {
    const r: Replica = await launch(o);
    try {
      runs.push(await perform(r, w));
    } finally {
      await r.stop();
    }
  }
  return runs;
}

describe('AC4 #4437.d23ca11b Every top-level workflow completes in at most 2 interactions of View, Select, Answer and Type, with no tab or dock shown', () => {
  it('AC4 answering, steering, opening a page and changing a preference each finish in two interactions or fewer, write only from Answer or Type, and show a list | page window with no tab or dock', async () => {
    const runs = await runEach([ANSWER_FIRST, ANSWER_FROM_LIST, STEER_SESSION, OPEN_PAGE, CHANGE_PREFERENCE]);
    expect(runs.flatMap(judge)).toEqual([]);
  }, 30 * MIN);

  it('AC4 with the board plug-in installed, Refresh board chosen in ⌘K only drafts it in the box and runs on Return, and its page opens from ⌘K into the page region of a list | page window', async () => {
    const runs = await runEach([RUN_COMMAND, OPEN_PLUGIN_PAGE], { board: true });
    expect(runs.flatMap(judge)).toEqual([]);
  }, 30 * MIN);

  it('AC4 wrong programs: the planted band along the window foot fails as a third region, and the planted list that drops presses fails answering from the list', async () => {
    const [band] = await runEach([ANSWER_FIRST], { plant: 'band-repeats-row' });
    const [drops] = await runEach([ANSWER_FROM_LIST], { plant: 'list-drops-presses' });
    expect(judge(band!).join('\n')).toMatch(/has 3 top-level regions, not two/);
    expect(judge(drops!).join('\n')).toMatch(/answer another ask from the list doesn't reach its goal/);
  }, 30 * MIN);

  it('AC4 wrong programs: a workflow padded to three interactions, an answer counted as a Select, and a tab list in the window each fail', async () => {
    const padded: Workflow = { ...ANSWER_FROM_LIST, name: 'padded', steps: [ANSWER_FROM_LIST.steps[0]!, ...ANSWER_FROM_LIST.steps] };
    const selectAnswers: Workflow = { ...ANSWER_FIRST, name: 'select answers', steps: [{ ...ANSWER_FIRST.steps[0]!, op: 'Select' }] };
    const [three, writing] = await runEach([padded, selectAnswers]);
    expect(judge(three!).join('\n')).toMatch(/padded takes 3 interactions, more than 2/);
    expect(judge(writing!).join('\n')).toMatch(/select answers, interaction 1 \(Select: .*\) wrote ask\.answer/);
    const seen = writing!.steps[0]!.seen;
    const tabbed = structuredClone(seen);
    tabbed.snapshot.tree.children.push({ role: 'tab_list', name: 'Pages', value: null, id: 'tabs', bounds: [520, 0, 2504, 48], children: [{ role: 'tab', name: 'Decided', value: null, bounds: [520, 0, 200, 48], children: [] }] });
    expect(shapeProblems(seen, 'as drawn')).toEqual([]);
    expect(shapeProblems(tabbed, 'with a tab list').join('\n')).toMatch(/a tab_list node[\s\S]*a tab node "Decided"/);
  }, 30 * MIN);
});
