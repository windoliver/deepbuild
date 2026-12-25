import { describe, expect, it } from 'vitest';
import { failsNaming, none, shown, useDir, useShow } from '../433/helpers.ts';
import {
  PACK_AT, PICTURE, SLOW, aliasesOf, boardDoc, censusCheck, censusRows, errorsOf, expansionProblems, putPicture, showAll, unknownKinds,
  type Expect, type JsonObject, type Planted, type Shown,
} from './helpers.ts';

const bin = useShow();
const dir = useDir();

interface Word { word: string; id: string; params: JsonObject; makes: Expect[] }
const frameOf = (id: string): Expect[] => [{ id: `${id}.frame`, kind: 'frame@1' }];
const WORDS = (texture: string): Word[] => [
  { word: 'Node2D', id: 'node', params: { position: [10, 10] }, makes: [{ id: 'node.node', kind: 'group@1' }] },
  { word: 'Sprite2D', id: 'sprite', params: { texture, texture_size: [PICTURE.w, PICTURE.h], position: [100, 50] }, makes: [{ id: 'sprite.sprite', kind: 'image@1' }] },
  { word: 'Label', id: 'label', params: { text: 'Score' }, makes: [{ id: 'label.label', kind: 'text@1' }] },
  { word: 'Control', id: 'control', params: { size: [40, 40] }, makes: frameOf('control') },
  { word: 'Panel', id: 'panel', params: { size: [40, 40] }, makes: frameOf('panel') },
  { word: 'PanelContainer', id: 'panelbox', params: {}, makes: frameOf('panelbox') },
  { word: 'MarginContainer', id: 'margin', params: {}, makes: frameOf('margin') },
  { word: 'CenterContainer', id: 'center', params: { size: [80, 80] }, makes: frameOf('center') },
  { word: 'HBoxContainer', id: 'row', params: {}, makes: frameOf('row') },
  { word: 'VBoxContainer', id: 'column', params: {}, makes: frameOf('column') },
  { word: 'GridContainer', id: 'grid', params: { columns: 2 }, makes: frameOf('grid') },
  { word: 'Button', id: 'button', params: { text: 'Go' }, makes: [{ id: 'button.frame', kind: 'frame@1' }, { id: 'button.label', kind: 'text@1' }] },
];
const MAPPED_3D = ['Camera3D', 'MeshInstance3D', 'OmniLight3D', 'SpotLight3D'];
const PLANTED_WORD = 'GridContainer';

async function shownWords(planted?: Planted): Promise<{ words: Word[]; named: Shown; absent: Shown }> {
  const texture = await putPicture(dir());
  const words = WORDS(texture);
  const items = Object.fromEntries(words.map((w) => [w.id, { kind: w.word, params: w.params }]));
  const runs = [
    { title: 'the 12 words with the pack in the document\'s packs', doc: boardDoc('Twelve 2D and screen words', [800, 600], items, [PACK_AT], texture), paths: [] },
    { title: 'the 12 words with the pack installed and absent from the document\'s packs', doc: boardDoc('Twelve 2D and screen words, no pack named', [800, 600], items, [], texture), paths: [] },
  ];
  const [named, absent] = showAll(bin(), dir(), runs, planted);
  return { words, named: named!, absent: absent! };
}

function namedProblems(words: Word[], s: Shown): string[] {
  const unknown = unknownKinds(s.reply).map((e) => {
    const w = words.find((x) => e.path === `items/${x.id}/kind`);
    return `${w ? `${w.word} \`${w.id}\`` : e.path}: unknown_kind with ${PACK_AT} in the document's packs: ${shown(e.raw)}`;
  });
  const errors = errorsOf(s.reply).map((e) => `${s.title}: error ${shown(e.raw)}`);
  const expansions = words.flatMap((w) => expansionProblems(s.reply, w.word, w.id, w.makes));
  return [...unknown, ...errors, ...expansions];
}

function absentProblems(words: Word[], s: Shown): string[] {
  const unknown = unknownKinds(s.reply);
  const out: string[] = [];
  if (unknown.length !== words.length) out.push(`${s.title}: ${unknown.length} unknown_kind entries, not ${words.length}: ${shown(unknown.map((e) => e.raw))}`);
  for (const w of words) {
    const path = `items/${w.id}/kind`;
    const at = unknown.filter((e) => e.path === path);
    if (at.length !== 1) { out.push(`${w.word} \`${w.id}\`: ${at.length} unknown_kind entries at ${path}, not 1`); continue; }
    const e = at[0]!;
    if (e.severity !== 'notice') out.push(`${w.word} \`${w.id}\`: unknown_kind at severity ${e.severity}, not notice`);
    if (!e.fix.includes(PACK_AT)) out.push(`${w.word} \`${w.id}\`: the unknown_kind fix ${shown(e.fix)} doesn't name ${PACK_AT}`);
  }
  return out;
}

describe('#2038.c52d04cc the 12 mapped words', () => {
  it('#2038.c52d04cc the census maps the four 3D names and the 12 words, which are the pack\'s aliases, and census --check passes', () => {
    const words = WORDS('').map((w) => w.word);
    const mapped = censusRows().filter((r) => r.state === 'mapped').map((r) => r.name).sort();
    expect(mapped, `${PACK_AT}'s mapped census rows`).toEqual([...MAPPED_3D, ...words].sort());
    expect(aliasesOf().sort(), `${PACK_AT}'s aliases`).toEqual([...MAPPED_3D, ...words].sort());
    const r = censusCheck();
    const stated = r.lines.filter((l) => /^(PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/.test(l));
    expect({ status: r.status, others: stated.filter((l) => !l.startsWith('PASS')) }, `node scripts/census.mjs --check:\n${r.output.slice(0, 4000)}`).toEqual({ status: 0, others: [] });
    expect(stated.some((l) => l.startsWith('PASS census:') && l.includes(`scene_m@1 maps ${MAPPED_3D.length + words.length} of `)), `a PASS line counts scene_m@1's 16 mapped names:\n${stated.join('\n')}`).toBe(true);
  });

  it('#2038.c52d04cc a document of the 12 words checks with 0 unknown_kind with the pack in its packs, and raises 12, each fix naming the pack, with the pack absent from them', async () => {
    const { words, named, absent } = await shownWords();
    none([...namedProblems(words, named), ...absentProblems(words, absent)], 'the 12 words');
  }, SLOW);

  it('#2038.c52d04cc the planted scene2d_alias_dropped raises 1 unknown_kind in the first run and fails, naming the word', async () => {
    const { words, named } = await shownWords('scene2d_alias_dropped');
    const problems = namedProblems(words, named);
    failsNaming(problems, [PLANTED_WORD], 'the planted scene2d_alias_dropped');
    expect(unknownKinds(named.reply).map((e) => e.path), 'the twin raises exactly one unknown_kind, at the dropped word').toEqual(['items/grid/kind']);
  }, SLOW);
});
