import { describe, expect, it } from 'vitest';
import {
  answer, answered, ASKS, BOARD_COMMAND, BOARD_PAGE, boxSaid, chromeFailures, clickRow, conceptFailures, CRITERION,
  draftNames, driveBinary, find, lastStepWrote, link, MIN, noted, openingSnapshot, requireMacos, SESSIONS, shownNames, shows,
  type, useCleanup, viewMenu, walk, walkAll, writeFailures, type Workflow,
} from './helpers.ts';

useCleanup();

const askPage = (handle: string): string => `ask/${handle.slice('ask:'.length)}`;
const SOUNDS = /sound/i;
const REFRESH = /refresh board|ext\.board\.refresh/i;

const CORE: Workflow[] = [
  { name: 'Answer the ask the window opens on', steps: [answer('green')], goal: answered(ASKS.taste.handle, 'green') },
  { name: 'Answer an ask from its row', steps: [clickRow(ASKS.choice.handle), answer('files')], goal: answered(ASKS.choice.handle, 'files') },
  { name: 'Answer an ask from its link', steps: [link(`deepbuild://${askPage(ASKS.push.handle)}`), answer('decline')], goal: answered(ASKS.push.handle, 'decline') },
  { name: 'Open a session from its row', steps: [clickRow(`session:${SESSIONS.B.id}`)], goal: shows(`session/${SESSIONS.B.id}`) },
  { name: 'Open a session from ⌘K', steps: [find(SESSIONS.B.title)], goal: shows(`session/${SESSIONS.B.id}`) },
  { name: 'Steer a session', steps: [clickRow(`session:${SESSIONS.D.id}`), type('use the cached totals')], goal: noted(SESSIONS.D.id, 'use the cached totals') },
  { name: 'Start new work on a project', steps: [clickRow('project:none'), type('Add a dark mode to the docs site')], goal: boxSaid(/dark mode/) },
  ...['Agents', 'Rules', 'Decided'].flatMap((page): Workflow[] => [
    { name: `Open ${page} from the View menu`, steps: [viewMenu(page)], goal: shows(`page/${page.toLowerCase()}`) },
    { name: `Open ${page} from ⌘K`, steps: [find(page)], goal: shows(`page/${page.toLowerCase()}`) },
  ]),
  { name: 'Change a preference', from: 'project/none', steps: [find('Sounds', 'cmd-,', draftNames(SOUNDS)), type()], goal: lastStepWrote(SOUNDS) },
];

const PLUG_IN: Workflow[] = [
  { name: 'Open a plug-in page from the View menu', board: true, steps: [viewMenu(BOARD_PAGE)], goal: shows('page/Board/alpha') },
  { name: 'Run a plug-in command', board: true, from: 'project/none', steps: [find(BOARD_COMMAND, 'cmd-k', draftNames(REFRESH)), type()], goal: lastStepWrote(REFRESH) },
];

describe(`AC4 ${CRITERION}: every top-level workflow completes in at most 2 interactions of View, Select, Answer and Type, with no tab or dock shown`, () => {
  it(`AC4 ${CRITERION}: answering, opening, steering, starting work, opening a page and changing a preference each reach their goal in at most 2 interactions, only Answer and Type write, and no tab or third region shows`, async () => {
    requireMacos();
    expect(await walkAll(CORE, await driveBinary(false))).toEqual([]);
  }, 30 * MIN);

  it(`AC4 ${CRITERION} wrong program: a list that drops every press (list-drops-presses) fails, naming the workflows that start with a row`, async () => {
    requireMacos();
    const failures = (await walkAll(CORE, await driveBinary(true), { DEEP_HUB_PLANT: 'list-drops-presses' })).join('\n');
    expect(failures).toMatch(/Open a session from its row: does not reach its goal/);
    expect(failures).toMatch(/Steer a session: [^\n]*(does not reach its goal|only Answer answers)/);
  }, 30 * MIN);

  it(`AC4 ${CRITERION}: a plug-in page opens from the View menu, and its command chosen in ⌘K writes nothing and drafts a preview naming it, sent by Return in the box`, async () => {
    requireMacos();
    expect(await walkAll(PLUG_IN, await driveBinary(false))).toEqual([]);
  }, 30 * MIN);

  it(`AC4 ${CRITERION} wrong program: the plug-in command taken in 3 interactions, and a ⌘K choice that writes command.run, each fail`, async () => {
    requireMacos();
    const three: Workflow = { name: 'Run a plug-in command the long way', board: true, from: 'project/none', steps: [find(BOARD_COMMAND), viewMenu('Decided'), type()], goal: () => null };
    expect((await walk(three, await driveBinary(false))).join('\n')).toMatch(/takes 3 interactions[^\n]*more than 2/);
    expect(writeFailures(find(BOARD_COMMAND), [{ method: 'command.run', params: { action: 'ext.board.refresh' } }]).join('\n')).toMatch(/Select \(cmd-k, "Refresh board", Return\) wrote [^\n]*command\.run[^\n]*only Answer and Type write/);
  }, 30 * MIN);

  it(`AC4 ${CRITERION}: no menu item, ⌘K entry or name in the window says tab or dock, with or without a plug-in`, async () => {
    requireMacos();
    const bin = await driveBinary(false);
    expect(conceptFailures([...await shownNames(bin, false), ...await shownNames(bin, true)])).toEqual([]);
  }, 30 * MIN);

  it(`AC4 ${CRITERION} wrong program: a window with a band along its foot (band-repeats-row), a tab list, or an item named for a tab fails`, async () => {
    requireMacos();
    const banded = (await walk(CORE[3]!, await driveBinary(true), { DEEP_HUB_PLANT: 'band-repeats-row' })).join('\n');
    expect(banded).toMatch(/a top-level region spans the list \| page split: group \(band\)/);
    const s = await openingSnapshot(await driveBinary(false));
    const tabbed = { ...s, tree: { ...s.tree, children: [...s.tree.children, { role: 'tab_list', name: 'Pages', value: null, id: 'tabs', bounds: [520, 0, 2504, 64], children: [] }] } };
    expect(chromeFailures(tabbed).join('\n')).toMatch(/a tab_list node is shown: tab_list "Pages" \(tabs\)/);
    expect(conceptFailures([{ where: 'the menu item View ▸ Show pages as tabs', name: 'Show pages as tabs' }]).join('\n')).toMatch(/names a tab or dock/);
  }, 30 * MIN);
});
