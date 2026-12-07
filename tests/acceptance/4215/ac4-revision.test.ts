import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, deepShow, events, aboutDoc, showArgs, showSchema, t393 } from '../806/helpers.ts';
import { CLAUDE, expectRecorded, openFigures, sessionId, showFigure } from '../806/figure.ts';
import { AC, docId, openSide, panelOf, patch, pictures, scratch, showBinary } from './core.mjs';

const DOCUMENTS = 3;
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
afterEach(cleanup, 60_000);
beforeAll(() => { showBinary(); }, 900_000);

describe(`${AC[4]} a whole revision and a patch still answer with presented, and the hub records each`, () => {
  it(`${AC[4]} the core's answers to a whole revision and to a patch carry presented, with a writer-layer picture for each of the ${DOCUMENTS} documents on the panel`, async () => {
    const space = scratch();
    const side = openSide();
    open.push({ side, space });
    const whole = await panelOf(side, space.evidence, DOCUMENTS);
    expect(whole.presented?.doc, `the whole revision's answer presents its document: ${JSON.stringify(whole).slice(0, 400)}`).toBe(docId(DOCUMENTS));
    expect(whole.presented?.rev, 'at its revision').toBe(whole.reply.rev);
    expect(pictures(whole.presented).length, 'with a picture of each writer layer on the panel').toBe(DOCUMENTS);
    const patched = await side.send({ call: patch(docId(1), 1, 1) });
    expect(patched.reply?.outcome, `the patch is applied: ${JSON.stringify(patched.reply).slice(0, 400)}`).toBe('applied');
    expect(patched.presented?.doc, `the patch's answer presents its document: ${JSON.stringify(patched).slice(0, 400)}`).toBe(docId(1));
    expect(patched.presented?.rev, 'at the revision the patch made').toBe(patched.reply.rev);
    expect(patched.presented?.patch, 'naming the patch').toBe(patch(docId(1), 1, 1).patch.patch);
    expect(pictures(patched.presented).length, 'with a picture of each writer layer on the panel').toBe(DOCUMENTS);
  }, 600_000);

  it(`${AC[4]} through the hub, a whole revision and a patch are each recorded by hash as #806's suite reads them`, async () => {
    const f = await openFigures({ app: false });
    const shown = await showFigure(f, CLAUDE, t393.DOC.a);
    expect(shown.reply['outcome'], `the figure is presented: ${JSON.stringify(shown.reply).slice(0, 400)}`).toBe('presented');
    const first = await expectRecorded(f, CLAUDE, t393.DOC.a);
    const stand = f.stands.get(CLAUDE.label);
    const call = { doc: t393.DOC.a, patch: { patch: '01JB4215P00000000000000099', doc: t393.DOC.a, base: 1, reason: 'a #4215 test patch', ops: [{ op: 'set', id: 'bar-tests', path: 'items/bar-tests/params/box', value: [16, 90, 150, 16] }] } };
    await stand.stamp(f.hub, 'deep_show', showArgs(call, await showSchema(stand)));
    const patched = await deepShow(stand, call, 'the patch through deep_show');
    expect(patched.reply['outcome'], `the patch is applied: ${JSON.stringify(patched.reply).slice(0, 400)}`).toBe('applied');
    expect(patched.reply['rev'], 'at revision 2').toBe(2);
    const held = aboutDoc(await events(f.hub), t393.DOC.a).filter((e) => e.data?.rev === 2 && typeof e.data?.hash === 'string');
    expect(held.map((e) => ({ session: e.session, writer: e.writer })), 'the record holds revision 2 by hash, written by the session\'s own connection').toEqual([{ session: sessionId(CLAUDE), writer: `mcp:${sessionId(CLAUDE)}` }]);
    expect(held[0].data.hash, 'a revision other than the whole one').not.toBe(first);
  }, 600_000);
});
