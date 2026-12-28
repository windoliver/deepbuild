import { describe, expect, it } from 'vitest';
import { derivedOf, failsNaming, isObject, none, shown, useDir, useShow } from '../433/helpers.ts';
import { PACK_AT, SLOW, boardDoc, censusRows, entriesOf, showAll, type CensusRow, type Planted, type Shown } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const REASONS = ['imperative', 'renderer', 'superseded', 'no_counterpart'];
const FRAME_TIME = [
  { word: 'Timer', id: 'timer' },
  { word: 'MainLoop', id: 'loop' },
] as const;
const REFUSED = ['MainLoop', 'Timer', 'VisibleOnScreenEnabler2D', 'HTTPRequest', 'MultiplayerSynchronizer'] as const;

function rowOf(word: string): CensusRow | undefined {
  return censusRows().find((r) => r.name === word);
}

function rowProblems(word: string, stepCount: boolean): string[] {
  const row = rowOf(word);
  if (!row) return [`${word}: ${PACK_AT}'s census has no row for it`];
  const out: string[] = [];
  if (row.state !== 'refused') out.push(`${word}: its census row is ${row.state}, not refused`);
  if (!row.reason || !REASONS.includes(row.reason)) out.push(`${word}: its census row's reason is ${shown(row.reason)}, not one of ${REASONS.join(', ')}`);
  if (!row.target?.trim()) out.push(`${word}: its census row's target, what to write instead, is ${shown(row.target)}`);
  else if (stepCount && !(/logic@1/.test(row.target) && /\bsteps?\b/i.test(row.target))) out.push(`${word}: its census row's target "${row.target}" names no step count in a logic@1 item`);
  return out;
}

function refusalProblems(s: Shown, word: string, id: string): string[] {
  const row = rowOf(word);
  if (!row?.reason || !row.target) return [`${word}: ${PACK_AT}'s census row gives no reason and target to hold the refusal to`];
  const path = `items/${id}/kind`;
  const at = entriesOf(s.reply).filter((e) => e.path === path);
  const refusal = at.find((e) => e.code === 'out_of_range' && e.severity === 'error');
  if (!refusal) return [`${word} \`${id}\`: no out_of_range error at ${path}; the entries there were ${shown(at.map((e) => e.raw))}, and all were ${shown(entriesOf(s.reply).map((e) => e.raw))}`];
  const out: string[] = [];
  const sentence = `${PACK_AT} refuses \`${word}\`: ${row.reason}; write ${row.target} instead.`;
  if (!refusal.fix.includes(sentence)) out.push(`${word} \`${id}\`: the refusal's fix is ${shown(refusal.fix)}, which doesn't say "${sentence}"`);
  const close = refusal.close.filter(isObject).find((c) => c['name'] === PACK_AT && c['refuses'] === word);
  if (!close) out.push(`${word} \`${id}\`: the refusal's close names hold no {name: ${PACK_AT}, refuses: ${word}}: ${shown(refusal.close)}`);
  else if (close['reason'] !== row.reason || close['target'] !== row.target) out.push(`${word} \`${id}\`: the close entry ${shown(close)} doesn't carry the row's reason ${shown(row.reason)} and target ${shown(row.target)}`);
  const drawn = derivedOf(s.reply, id);
  if (drawn.length) out.push(`${word} \`${id}\`: refused, yet drawn as ${drawn.map((d) => `${d.id} ${d.kind}`).join(', ')}`);
  return out;
}

function frameTimeProblems(planted?: Planted): Map<string, string[]> {
  const runs = FRAME_TIME.map((f) => ({
    title: `a document using ${f.word}`,
    doc: boardDoc(`A document that writes ${f.word}`, [400, 300], { [f.id]: { kind: f.word, params: {} } }, [PACK_AT]),
    paths: [],
  }));
  const seen = showAll(bin(), dir(), runs, planted);
  return new Map(FRAME_TIME.map((f, i) => [f.word, refusalProblems(seen[i]!, f.word, f.id)]));
}

describe('#2038.87ca8e70 the frame-time words are refused with the row\'s reason and what to write instead', () => {
  it('#2038.87ca8e70 the census refuses the five words with a reason and a target, the frame-time ones naming a step count in a logic item', () => {
    none(REFUSED.flatMap((w) => rowProblems(w, w === 'Timer' || w === 'MainLoop')), 'the refused census rows');
  });

  it('#2038.87ca8e70 with the pack in the document\'s packs, Timer and MainLoop are each refused with the row\'s reason and a fix naming its step count in a logic item', () => {
    none([...frameTimeProblems().values()].flat(), 'the frame-time refusals');
  }, SLOW);

  it('#2038.87ca8e70 the planted scene2d_timer_target_removed gives Timer a fix with the reason alone and fails, naming the word', () => {
    const p = frameTimeProblems('scene2d_timer_target_removed');
    failsNaming(p.get('Timer')!, ['Timer'], 'the planted scene2d_timer_target_removed');
    expect(p.get('MainLoop'), 'the twin leaves MainLoop\'s refusal as it was').toEqual([]);
  }, SLOW);

  it('#2038.87ca8e70 the planted scene2d_mainloop_target_removed gives MainLoop a fix with the reason alone and fails, naming the word', () => {
    const p = frameTimeProblems('scene2d_mainloop_target_removed');
    failsNaming(p.get('MainLoop')!, ['MainLoop'], 'the planted scene2d_mainloop_target_removed');
    expect(p.get('Timer'), 'the twin leaves Timer\'s refusal as it was').toEqual([]);
  }, SLOW);
});
