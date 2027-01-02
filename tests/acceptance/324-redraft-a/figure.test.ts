import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  AC5, CLI, KIND, NODE, Session, claimsOf, cleanup, decision, lastPos, listed, lockedTask, must, plan, replyText, req, said, setShow, settle, shown, taskVerdicts, type Draft,
  type Line, type Ran,
} from '../324/helpers.ts';
import { claimLists, expectThat, openApprovedRepo, passedRuns, tasteCallsAfterStop, tasteCallsOnceOne } from './world.ts';

afterEach(cleanup, 60_000);

const DOC = `01JB7D${'0'.repeat(15)}R324A`;
const ASK = 'relabel the y axis of the revenue figure to Revenue (USD)';
const AXIS = 'axis-y';
const SERIES = ['series-revenue', 'series-cost'];
const LEGEND = 'legend';
const EXTRA = [...SERIES, LEGEND];
const FIGURE_CHECK = '.deepbuild/checks/figure-valid.json';
const FIGURE_CHECK_BYTES = `${JSON.stringify({ kind: 'document.validate', doc: DOC, input: {} })}\n`;

const bar = (name: string, box: number[], role: string): Line => ({ kind: 'rect@1', name, params: { box, paint: { fill: { role } } } });
const words = (name: string, text: string, pos: [number, number]): Line => ({ kind: 'text@1', name, params: { text, font: 'body', size: 13, box: { w: 160, h: 20 } }, at: { pos: [...pos, 0] } });

function figure(yAxis: string, seriesRole: string, legendAt: [number, number]): Line {
  const items: Record<string, Line> = {
    back: bar('Backdrop', [0, 0, 320, 200], 'ground'),
    title: words('Title', 'Revenue by quarter', [16, 8]),
    'axis-x': words('X axis', 'Quarter', [120, 182]),
    [AXIS]: words('Y axis', yAxis, [4, 90]),
    'series-revenue': bar('Revenue series', [60, 60, 40, 110], seriesRole),
    'series-cost': bar('Cost series', [120, 100, 40, 70], seriesRole),
    [LEGEND]: words('Legend', 'Revenue, Cost', legendAt),
  };
  return {
    format: 1, profile: 'board', title: 'Revenue by quarter', description: 'Revenue and cost by quarter.', size: [320, 200],
    items: Object.fromEntries(Object.entries(items).map(([id, item], i) => [id, { id, order: `a${i}`, ...item }])),
  };
}
const AS_IT_STOOD = figure('Revenue', 'muted', [200, 30]);
const WITH_EXTRA_CHANGES = figure('Revenue (USD)', 'accent', [200, 160]);

const DRAFT: Draft = {
  ask: ASK, kind: KIND, plan: plan({ parts: [AXIS] }), deliverables: [], budget: null,
  requirements: [req('R1', 'The revenue figure is valid with its y axis (axis-y) reading "Revenue (USD)"', { check: FIGURE_CHECK, on_base: 'passes' })],
};

const namesId = (text: string, id: string): boolean => new RegExp(`(^|[^\\w-])${id}(?![\\w-])`).test(text);
const inList = (list: string[], id: string): boolean => list.some((entry) => namesId(entry, id));
const sentBackNamingExtra = (r: Ran): boolean => decision(r) === 'deny' && EXTRA.some((id) => namesId(replyText(r), id));

async function draw(s: Session, file: string, document: Line, what: string): Promise<void> {
  writeFileSync(file, `${JSON.stringify(document)}\n`);
  const runs: Ran[] = [];
  const call = await s.bash(`deep show --doc ${DOC} --document ${file} --json`, async () => {
    const drawn = await s.exec(NODE, [CLI, 'show', '--doc', DOC, '--document', file, '--json']);
    runs.push(drawn);
    return { stdout: drawn.stdout, stderr: drawn.stderr, interrupted: false, isImage: false };
  });
  must(call.allowed, `BLOCKED: ${AC5} the agent's deep show of ${what} must be allowed: ${shown(call.before)}`);
  must(runs[0]?.code === 0, `BLOCKED: ${AC5} the agent's deep show must present ${what}: ${runs.map(shown).join() || 'it never ran'}`);
}

describe(`${AC5} a figure claim asked to relabel one axis lists its other changes by ID, sends them back once, then brings them to you as one taste call`, () => {
  it(`${AC5} ${EXTRA.join(', ')} are listed by ID without ${AXIS}, sent back once, then are one taste call that never lists ${AXIS}, and no verdict is FAIL (redraft a)`, async () => {
    const show = { panels: { main: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'main' } } };
    const { w, hub } = await openApprovedRepo({ drafts: [DRAFT], show, fixed: true }, { [FIGURE_CHECK]: FIGURE_CHECK_BYTES });
    const s = new Session(w);
    setShow(w, { ...show, names: { [s.id]: 'Claude Code: revenue figure' } });
    await s.start();
    await draw(s, join(w.tmp, 'figure-before.json'), AS_IT_STOOD, 'the figure as it stood');
    await s.typed(ASK);
    const ref = await lockedTask(hub, s, ASK, AC5);
    const since = await lastPos(hub);
    await draw(s, join(w.tmp, 'figure-after.json'), WITH_EXTRA_CHANGES, 'the changed figure');
    const patched = (e: { kind: string; log_pos: number }): boolean => e.kind === 'doc.patched' && e.log_pos > since;
    must((await settle(hub, (all) => all.some(patched))).some(patched), `BLOCKED: ${AC5} the changed figure must be in the record as a revision`);

    const first = await s.stop('The y axis now reads Revenue (USD). The series have a new color and the legend sits at the bottom.');
    const claimed = await settle(hub, (all) => claimsOf(all, ref, since).length > 0);
    must(claimsOf(claimed, ref, since).length > 0, `BLOCKED: ${AC5} the first stop must make a claim for ${ref}`);
    await passedRuns(hub, ref, since, ['unit', FIGURE_CHECK], AC5);
    const { accepted, record } = await claimLists(hub, ref, since, (list) => EXTRA.every((id) => inList(list, id)) && !inList(list, AXIS));
    expectThat(accepted.length > 0, `${AC5} the claim lists ${EXTRA.join(', ')} by ID as outside the plan, without ${AXIS}: ${listed(record)}`);
    const told = replyText(first);
    expectThat(decision(first) === 'deny' && EXTRA.every((id) => namesId(told, id)), `${AC5} the first stop is sent back naming ${EXTRA.join(', ')}: ${decision(first)}, ${told.slice(0, 600) || 'no words'}`);
    expectThat(told.split('\n').every((line) => !(namesId(line, AXIS) && EXTRA.some((id) => namesId(line, id)))), `${AC5} the send-back never lists the relabeled ${AXIS} with them: ${told.slice(0, 600)}`);

    await s.read('src/auth.js');
    const second = await s.stop('Each change is needed: the new color and the lower legend keep the longer axis label readable.');
    expectThat(!sentBackNamingExtra(second), `${AC5} they are sent back once, and the second stop was sent back for them again: ${replyText(second).slice(0, 600)}`);
    const raised = await tasteCallsOnceOne(hub, since);
    expectThat(raised.length === 1, `${AC5} still there after the send-back, they come to you as one taste call: ${listed(raised)}`);
    const shownToYou = JSON.stringify(raised[0]!.data);
    expectThat(EXTRA.every((id) => namesId(shownToYou, id)), `${AC5} the taste call names ${EXTRA.join(', ')}: ${said(raised[0])}`);
    expectThat(!namesId(shownToYou, AXIS), `${AC5} the taste call never lists the relabeled ${AXIS}: ${said(raised[0])}`);

    const before = await lastPos(hub);
    await s.read('src/auth.js');
    const third = await s.stop('The figure stands as drawn.');
    expectThat(!sentBackNamingExtra(third), `${AC5} they are sent back once, and the third stop was sent back for them again: ${replyText(third).slice(0, 600)}`);
    const counted = await tasteCallsAfterStop(hub, s, since, before, AC5);
    expectThat(counted.length === 1, `${AC5} the same question never comes to you twice: ${listed(counted)}`);
    const verdicts = taskVerdicts(await settle(hub, (all) => taskVerdicts(all, ref, since).length > 0), ref, since);
    must(verdicts.length > 0, `BLOCKED: ${AC5} the task's claims must get a verdict`);
    expectThat(verdicts.every((v) => v.data.outcome !== 'FAIL'), `${AC5} no verdict is FAIL for the extra changes alone: ${listed(verdicts)}`);
  }, 600_000);
});
