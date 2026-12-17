import { describe, it } from 'vitest';
import { NO_ROOM, sword } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, answered, asksAbout, editArgs, failsNaming, job, none, pickOf, ranEdit, shaOf, show, statusOf } from './helpers.ts';

const PROBE = 'the edited figure, edited again';

async function picked(plant?: string): Promise<string[]> {
  const ran = await ranEdit(sword(), { plant });
  if (ran.failures.length) return ran.failures;
  if (statusOf(ran.r) !== 'done') return [`the sword edit isn't done: ${ran.r.text.slice(0, 1200)}`];
  const { w, r } = ran;
  const { ask, failures } = await pickOf(ran);
  const out = [...failures];
  const made = shaOf(r, 'frame.0');
  const probe = editArgs(PROBE, made, [ran.e.stored.w, ran.e.stored.h], NO_ROOM, { change: 'lower the sword' });
  const sentBefore = w.provider.submits.length;
  const early = await job(w, probe);
  if (statusOf(early) !== 'BLOCKED' || early.value['check'] !== 'drawing.edit') out.push(`an edit of the new frame ${made} before its pick is answered isn't BLOCKED by drawing.edit: ${early.text.slice(0, 800)}`);
  if (w.provider.submits.length !== sentBefore) out.push(`an edit of the new frame ${made} before its pick is answered reached the provider`);
  if (!ask) return out;
  await answered(w.base, ask, 'take', AC[6]);
  const late = await job(w, probe);
  if (statusOf(late) === 'BLOCKED' && late.value['check'] === 'drawing.edit') out.push(`after take, an edit of the new frame ${made} is still BLOCKED by drawing.edit, so no item may name it: ${late.text.slice(0, 800)}`);
  if (w.provider.submits.length === sentBefore) out.push(`after take, the edit of the new frame ${made} never reached the provider: ${late.text.slice(0, 800)}`);
  const about = await asksAbout(w, [ran.source.sha, made]);
  const second = about.find((e) => e.id !== ask.id);
  if (second) out.push(`the record holds a second ask about the source: ask:${second.id}, ${show(second.data['question'] ?? second.data, 400)}`);
  console.log(`${AC[6]}: pick ask:${ask.id}; asks naming the source or the new frame: ${about.map((e) => `ask:${e.id}`).join(', ')}`);
  return out;
}

describe(`${AC[6]} the pick of an edit shows the region beside the source and approves only what changed`, () => {
  it(`${AC[6]} the pick for the first criterion's result shows the region beside the source, after take an item may name the new frame, and the record holds no second ask about the source`, async () => {
    none(await picked(), 'the pick of the sword edit');
  }, TIMEOUT);

  it(`${AC[6]} planted ${PLANTS.wholeFigure} asks about the whole figure and fails, naming the second ask`, async () => {
    failsNaming(await picked(PLANTS.wholeFigure), /^the record holds a second ask about the source: ask:\S+/, PLANTS.wholeFigure);
  }, TIMEOUT);
});
