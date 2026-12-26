import { describe, expect, it } from 'vitest';
import { NOTEBOOK, card, colorOf, failsNaming, filmOf, gridParts, lookOf, none, pageProblems, painted, paperGround, partsOf, still, useBins, useFolders, type Box, type Camera } from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const CARDS: Box[] = [[200, 60, 120, 60], [400, 220, 60, 30]];
const film = (camera?: Camera) => filmOf({ card: card(CARDS[0]!), corner: card(CARDS[1]!) }, camera ? { camera } : {});
const CORNER: Camera = { target: [480, 270], width: 240 };

describe('#2439 a still draws the look\'s paper under the layers', () => {
  it('the rules, the margin and the spine sit where the look puts them, in its roles, under both cards', () => {
    const picture = still(bin('deep-show'), folder(), film(), lookOf(paperGround(NOTEBOOK)));
    none(pageProblems(picture, { parts: partsOf(NOTEBOOK), cards: CARDS }), 'the notebook page');
  });

  it('a 2D camera twice as close on the page\'s corner shows the same paper twice as large, and the next pages repeat it', () => {
    const picture = still(bin('deep-show'), folder(), film(CORNER), lookOf(paperGround(NOTEBOOK)));
    none(pageProblems(picture, { parts: partsOf(NOTEBOOK), cards: CARDS, camera: CORNER }), 'the notebook page\'s corner');
  });

  it('a paper\'s grid rules both ways in the rules\' line or in role rule at 1 px, and a grid ground in its own role at 1 px', () => {
    const shot = (ground: ReturnType<typeof paperGround>) => still(bin('deep-show'), folder(), film(), lookOf(ground));
    const thick = { grid: 36, rules: { pitch: 90, first: 50, width: 3, role: 'margin', opacity: 1 } };
    none(pageProblems(shot(paperGround(thick)), { parts: partsOf(thick), cards: CARDS }), 'a grid in the rules\' line');
    none(pageProblems(shot(paperGround({ grid: 36 })), { parts: partsOf({ grid: 36 }), cards: CARDS }), 'a grid on paper with no rules');
    const own = gridParts(45, { width: 1, role: 'ink', opacity: 1 });
    none(pageProblems(shot({ kind: 'grid', params: { pitch: 45, role: 'ink' } }), { parts: own, cards: CARDS }), 'a grid ground');
  });

  it('planted: paper held still on the frame under the camera, a rule over a card, and rules one way for a grid each fail', () => {
    const held = still(bin('deep-show'), folder(), film(CORNER), lookOf(paperGround({ ...NOTEBOOK, anchor: 'frame' })));
    const corner = { parts: partsOf(NOTEBOOK), cards: CARDS, camera: CORNER };
    failsNaming(pageProblems(held, corner), 'the bare paper', 'paper that ignores the camera');
    const flat = still(bin('deep-show'), folder(), film(CORNER), lookOf(paperGround({})));
    expect(pageProblems(held, corner), 'paper held on the frame still draws its lines').not.toEqual(pageProblems(flat, corner));

    const page = still(bin('deep-show'), folder(), film(), lookOf(paperGround(NOTEBOOK)));
    const over = pageProblems(painted(page, [200, 70, 120, 4], colorOf('rule')), { parts: partsOf(NOTEBOOK), cards: CARDS });
    expect(over.map((f) => f.split(':')[0]), 'a rule over a card is the only fault').toEqual(['the card over the paper']);

    const oneWay = still(bin('deep-show'), folder(), film(), lookOf(paperGround({ rules: { pitch: 36, first: 36, width: 1, role: 'rule', opacity: 1 } })));
    const down = pageProblems(oneWay, { parts: partsOf({ grid: 36 }), cards: CARDS });
    expect(down.map((f) => f.split(':')[0]), 'the lines down are the only fault').toEqual(['the grid down']);
  });
});
