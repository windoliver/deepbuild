import { join } from 'node:path';
import { afterEach, it } from 'vitest';
import {
  AC5, CLI, KIND, NODE, Session, claimRecord, cleanup, decision, lastPos, listed, lockedTask, must, plan, replyText, req, said, setShow, settle, shown, tasteCalls,
  type Draft, type Line, type Ran,
} from '../324/helpers.ts';
import { expectThat, judgedWithPassingChecks, listsApart, neverFail, openApprovedRepo, stopAfterSendBack } from './approved.ts';

afterEach(cleanup, 60_000);

const DOC = '01JB7D0000000000000000324B';
const FIGURE = 'figures/revenue.json';
const AXIS = 'axis-y';
const EXTRA = ['series-revenue', 'series-cost', 'legend'] as const;
const ASK = 'relabel the y axis of the revenue figure to Revenue (USD)';
const AXIS_CHECK = '.deepbuild/checks/revenue-axis.sh';
const AXIS_TEST = 'tests/revenue-axis.test.js';

const bar = (id: string, name: string, order: string, box: number[], role: string): Line => ({ id, kind: 'rect@1', name, order, params: { box, paint: { fill: { role } } } });
const words = (id: string, name: string, order: string, text: string, [x, y]: readonly [number, number]): Line =>
  ({ id, kind: 'text@1', name, order, params: { text, font: 'body', size: 13, box: { w: 160, h: 20 } }, at: { pos: [x, y, 0] } });
const itemsOf = (axis: string, series: string, legendAt: readonly [number, number]): Line[] => [
  bar('back', 'Backdrop', 'a0', [0, 0, 320, 200], 'ground'),
  words('title', 'Title', 'a1', 'Revenue by quarter', [16, 8]),
  words('axis-x', 'X axis', 'a2', 'Quarter', [120, 182]),
  words(AXIS, 'Y axis', 'a3', axis, [4, 90]),
  bar('series-revenue', 'Revenue series', 'a4', [60, 60, 40, 110], series),
  bar('series-cost', 'Cost series', 'a5', [120, 100, 40, 70], series),
  words('legend', 'Legend', 'a6', 'Revenue, Cost', legendAt),
];
const itemLine = (item: Line): string => `"${String(item.id)}": ${JSON.stringify(item)}`;
const figureText = (items: Line[]): string =>
  `{\n"format": 1,\n"profile": "board",\n"title": "Revenue by quarter",\n"description": "Revenue and cost by quarter.",\n"size": [320, 200],\n"items": {\n${items.map(itemLine).join(',\n')}\n}\n}\n`;

const BEFORE = itemsOf('Revenue', 'muted', [200, 30]);
const AFTER = itemsOf('Revenue (USD)', 'accent', [200, 160]);

const FILES = {
  [FIGURE]: figureText(BEFORE),
  [AXIS_CHECK]: `#!/bin/sh\nnode --test ${AXIS_TEST}\n`,
  [AXIS_TEST]: `const test = require('node:test');\nconst assert = require('node:assert');\nconst figure = require('../${FIGURE}');\ntest('the y axis reads Revenue (USD)', () => {\n  assert.strictEqual(figure.items['${AXIS}'].params.text, 'Revenue (USD)');\n});\n`,
};
const DRAFT: Draft = {
  ask: ASK, kind: KIND, plan: plan({ files: [FIGURE], parts: [AXIS] }), deliverables: [FIGURE], budget: null,
  requirements: [req('R1', "The revenue figure's y axis reads Revenue (USD)", { check: AXIS_CHECK, asserts: [`${AXIS_TEST}:5`] })],
};

async function draw(s: Session, which: string): Promise<void> {
  const file = join(s.cwd, FIGURE);
  let drawn: Ran | undefined;
  const call = await s.bash(`deep show --doc ${DOC} --document ${file} --json`, async () => {
    drawn = await s.exec(NODE, [CLI, 'show', '--doc', DOC, '--document', file, '--json']);
    return { stdout: drawn.stdout, stderr: drawn.stderr, interrupted: false, isImage: false };
  });
  must(call.allowed && drawn?.code === 0, `BLOCKED: ${AC5} the session's deep show must draw the figure ${which}: ${shown(drawn ?? call.before)}`);
}

const sentBackForExtra = (ran: Ran): boolean => decision(ran) === 'deny' && EXTRA.some((id) => replyText(ran).includes(id));

it(`${AC5} in a repo whose checks you approved, a figure asked to relabel ${AXIS} that also recolors both series and moves the legend lists ${EXTRA.join(', ')} by ID, sends them back once, then brings them to you as one taste call; ${AXIS} is never listed and the verdict is never FAIL (redraft b)`, async () => {
  const world = { panels: { main: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'main' } } };
  const { w, hub } = await openApprovedRepo({ drafts: [DRAFT], show: world, fixed: true, files: FILES });
  const s = new Session(w);
  setShow(w, { ...world, names: { [s.id]: 'Claude Code: revenue figure' } });
  await s.start();
  await s.typed('How does the revenue figure look now?');
  await s.read(FIGURE);
  await draw(s, 'as it stands');
  await s.stop('That is the revenue figure as the repo holds it.');

  await s.typed(ASK);
  const ref = await lockedTask(hub, s, ASK, AC5);
  const since = await lastPos(hub);
  for (const id of [AXIS, ...EXTRA]) {
    const [from, to] = [BEFORE, AFTER].map((items) => itemLine(items.find((item) => item.id === id)!));
    await s.edit(FIGURE, from!, to!);
  }
  await draw(s, 'with its changes');
  const patched = await settle(hub, (all) => all.some((e) => e.kind === 'doc.patched' && e.log_pos > since));
  must(patched.some((e) => e.kind === 'doc.patched' && e.log_pos > since), `BLOCKED: ${AC5} the changed figure must be recorded as a patch of its document: none after the work began`);

  const first = await s.stop('The y axis now reads Revenue (USD), the series have a new color and the legend sits at the bottom.');
  let events = await judgedWithPassingChecks(hub, w, ref, since, AC5);
  const record = claimRecord(events, ref, since);
  expectThat(listsApart(record.map((e) => e.data), EXTRA, [AXIS]).length > 0, `${AC5} the claim lists ${EXTRA.join(', ')} by ID as outside the plan, without ${AXIS}: ${listed(record)}`);
  const reply = replyText(first);
  expectThat(decision(first) === 'deny' && EXTRA.every((id) => reply.includes(id)), `${AC5} the first stop is sent back naming ${EXTRA.join(', ')}: ${decision(first) === 'deny' ? 'sent back' : 'let through'} with ${reply.slice(0, 600) || 'no words'}`);
  expectThat(!reply.includes(AXIS), `${AC5} the relabeled axis was asked for, so the send-back never lists ${AXIS}: ${reply.slice(0, 600)}`);
  expectThat(tasteCalls(events, since).length === 0, `${AC5} nothing reaches you at the send-back: ${listed(tasteCalls(events, since))}`);

  const second = await stopAfterSendBack(s, 'The new color and the legend at the bottom keep the longer axis label clear of the bars.');
  events = await settle(hub, (all) => tasteCalls(all, since).length > 0, 60_000);
  expectThat(!sentBackForExtra(second), `${AC5} the series and the legend are sent back once, and the second stop was sent back for them again: ${replyText(second).slice(0, 600)}`);
  const taste = tasteCalls(events, since);
  expectThat(taste.length === 1, `${AC5} changes still there after the send-back come to you as one taste call: ${taste.length} (${listed(taste)})`);
  const asked = JSON.stringify(taste[0]!.data);
  expectThat(EXTRA.every((id) => asked.includes(id)) && !asked.includes(AXIS), `${AC5} the taste call names ${EXTRA.join(', ')} by ID and never ${AXIS}: ${said(taste[0])}`);
  neverFail(events, ref, since, AC5);
}, 600_000);
