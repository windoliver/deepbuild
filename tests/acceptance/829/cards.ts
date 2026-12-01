import { radians, type Card, type P2 } from './folds.ts';

export interface Spread { id: string; pages: [string, string]; size: [number, number]; spineGap?: number; cards: Card[] }

export const SIZE: [number, number] = [300, 200];
export const GUTTER_X = SIZE[0] / 2;
export const PAGE_WIDTH = SIZE[0] / 2;
export const DEFAULT_CALIPER = 0.25;
export const DEFAULT_SPINE_GAP = 2;

type Span = [number, number];
const rectangle = ([x0, x1]: Span, [y0, y1]: Span): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const withoutRepeats = (points: P2[]): P2[] => points.filter((p, k) => { const before = points[(k + points.length - 1) % points.length]!; return before[0] !== p[0] || before[1] !== p[1]; });

interface TentShape {
  id: string; left: string; right: string; leftReach: number; rightReach: number; leftPanel: Span; rightPanel: Span; tab: Span;
  cornerLeft?: number; cornerRight?: number; tabWidth?: number; caliper?: number;
}
export function tent(shape: TentShape): Card {
  const { cornerLeft = 0, cornerRight = 0, tabWidth = 10 } = shape;
  const cornerX = GUTTER_X + cornerRight - cornerLeft;
  const leftHinge = cornerX - shape.leftReach;
  const peak = leftHinge + shape.rightReach;
  const rightHinge = cornerX + shape.rightReach;
  const [leftEdge, rightEdge] = [leftHinge - tabWidth, rightHinge + tabWidth];
  const { leftPanel, rightPanel, tab } = shape;
  const leftLine: [P2, P2] = [[leftHinge, tab[0]], [leftHinge, tab[1]]];
  const rightLine: [P2, P2] = [[rightHinge, tab[0]], [rightHinge, tab[1]]];
  return {
    id: shape.id,
    mechanism: { kind: 'parallel', cornerLeft, cornerRight, leftReach: shape.leftReach, rightReach: shape.rightReach },
    outline: withoutRepeats([
      [leftEdge, tab[0]], [leftHinge, tab[0]], [leftHinge, leftPanel[0]], [peak, leftPanel[0]], [peak, rightPanel[0]], [rightHinge, rightPanel[0]], [rightHinge, tab[0]], [rightEdge, tab[0]],
      [rightEdge, tab[1]], [rightHinge, tab[1]], [rightHinge, rightPanel[1]], [peak, rightPanel[1]], [peak, leftPanel[1]], [leftHinge, leftPanel[1]], [leftHinge, tab[1]], [leftEdge, tab[1]],
    ]),
    folds: [
      { line: leftLine, kind: 'valley' },
      { line: [[peak, Math.max(leftPanel[0], rightPanel[0])], [peak, Math.min(leftPanel[1], rightPanel[1])]], kind: 'mountain' },
      { line: rightLine, kind: 'valley' },
    ],
    tabs: [
      { path: rectangle([leftEdge, leftHinge], tab), to: shape.left, line: leftLine },
      { path: rectangle([rightHinge, rightEdge], tab), to: shape.right, line: rightLine },
    ],
    parts: [rectangle([leftEdge, leftHinge], tab), rectangle([leftHinge, peak], leftPanel), rectangle([peak, rightHinge], rightPanel), rectangle([rightHinge, rightEdge], tab)],
    ...(shape.caliper === undefined ? {} : { caliper: shape.caliper }),
  };
}

interface VeeShape { id: string; left: string; right: string; apexY: number; opens: 1 | -1; halfAngle: number; crease: number; hinge: Span; tabWidth?: number }
export function vee(shape: VeeShape): Card {
  const { apexY, opens, tabWidth = 10 } = shape;
  const half = radians(shape.halfAngle);
  const at = (radius: number, fromCrease: number, side: -1 | 1): P2 => [GUTTER_X + side * radius * Math.sin(fromCrease), apexY + opens * radius * Math.cos(fromCrease)];
  const outward = ([x, y]: P2, side: -1 | 1): P2 => [x + side * tabWidth * Math.cos(half), y - opens * tabWidth * Math.sin(half)];
  const apex: P2 = [GUTTER_X, apexY];
  const tip = at(shape.crease, 0, 1);
  const [leftStart, leftEnd, rightStart, rightEnd] = [at(shape.hinge[0], half, -1), at(shape.hinge[1], half, -1), at(shape.hinge[0], half, 1), at(shape.hinge[1], half, 1)];
  const leftTab = [leftStart, outward(leftStart, -1), outward(leftEnd, -1), leftEnd];
  const rightTab = [rightStart, rightEnd, outward(rightEnd, 1), outward(rightStart, 1)];
  return {
    id: shape.id,
    mechanism: { kind: 'v', apexY, opens, halfAngle: half },
    outline: [apex, leftStart, outward(leftStart, -1), outward(leftEnd, -1), leftEnd, tip, rightEnd, outward(rightEnd, 1), outward(rightStart, 1), rightStart],
    folds: [{ line: [leftStart, leftEnd], kind: 'valley' }, { line: [apex, tip], kind: 'mountain' }, { line: [rightStart, rightEnd], kind: 'valley' }],
    tabs: [{ path: leftTab, to: shape.left, line: [leftStart, leftEnd] }, { path: rightTab, to: shape.right, line: [rightStart, rightEnd] }],
    parts: [[apex, leftEnd, tip], [apex, tip, rightEnd], leftTab, rightTab],
  };
}

export const spread = (id: string, cards: (left: string, right: string) => Card[], spineGap?: number): Spread => {
  const pages: [string, string] = [`${id}-left`, `${id}-right`];
  return { id, pages, size: SIZE, cards: cards(pages[0], pages[1]), ...(spineGap === undefined ? {} : { spineGap }) };
};

export const parallelCard = (left: string, right: string, id = 'tent'): Card =>
  tent({ id, left, right, leftReach: 50, rightReach: 70, leftPanel: [60, 140], rightPanel: [50, 150], tab: [70, 130] });

export const vFoldCard = (left: string, right: string, id = 'vee'): Card =>
  vee({ id, left, right, apexY: 100, opens: -1, halfAngle: 60, crease: 80, hinge: [10, 80] });

export function threeLineCard(left: string, right: string): Card {
  const card = parallelCard(left, right, 'tri');
  const third: P2[] = [[180, 150], [210, 150], [210, 160], [180, 160]];
  const after = card.outline.findIndex(([x, y]) => x === 220 && y === 150);
  return {
    ...card,
    outline: [...card.outline.slice(0, after + 1), [210, 150], [210, 160], [180, 160], [180, 150], ...card.outline.slice(after + 1)],
    folds: [...card.folds, { line: [[180, 150], [210, 150]], kind: 'valley' }],
    tabs: [...card.tabs, { path: third, to: right, line: [[180, 150], [210, 150]] }],
    parts: [...card.parts, third],
  };
}

export const COLLISION = { from: 81, to: 84, samplesEvery: 10, moved: 4, reach: 60, halfAngle: 60, apexY: 110 } as const;
const closing = (angle: number): number => Math.cos(radians(angle) / 2);
const dartSlope = Math.tan(radians(COLLISION.halfAngle));
const creaseThatReachesTheRidgeAt = (angle: number): number => (COLLISION.reach * (1 + (dartSlope * closing(angle)) ** 2)) / dartSlope;
const whereTheCreaseCrossesTheRidgeAt = (angle: number): number => COLLISION.apexY - (COLLISION.reach * (1 - (dartSlope * closing(angle)) ** 2)) / dartSlope;
export function passingThrough(left: string, right: string, movedAlongTheGutter = 0): Card[] {
  const near = whereTheCreaseCrossesTheRidgeAt(COLLISION.to) + movedAlongTheGutter;
  return [
    tent({ id: 'ridge', left, right, leftReach: COLLISION.reach, rightReach: COLLISION.reach, leftPanel: [near, near + 40], rightPanel: [near, near + 40], tab: [near + 5, near + 35], tabWidth: 8 }),
    vee({ id: 'dart', left, right, apexY: COLLISION.apexY, opens: -1, halfAngle: COLLISION.halfAngle, crease: creaseThatReachesTheRidgeAt(COLLISION.from), hinge: [10, 60], tabWidth: 8 }),
  ];
}

export const stickingOut = (left: string, right: string, reach: number): Card =>
  tent({ id: 'wide', left, right, leftReach: reach, rightReach: reach, leftPanel: [60, 140], rightPanel: [60, 140], tab: [70, 130], tabWidth: 8 });

export const stacked = (left: string, right: string, caliper: number): Card[] => [
  tent({ id: 'inner', left, right, leftReach: 40, rightReach: 40, leftPanel: [70, 130], rightPanel: [70, 130], tab: [80, 120], tabWidth: 8, caliper }),
  tent({ id: 'outer', left, right, leftReach: 60, rightReach: 60, leftPanel: [60, 140], rightPanel: [60, 140], tab: [70, 130], tabWidth: 8, caliper }),
];

export function book(): Spread[] {
  return [
    spread('s1', (left, right) => [
      tent({ id: 'step', left, right: 'tent', cornerLeft: 50, cornerRight: 0, leftReach: 20, rightReach: 20, leftPanel: [85, 115], rightPanel: [85, 115], tab: [90, 110], tabWidth: 8 }),
      parallelCard(left, right),
    ]),
    spread('s2', (left, right) => [vFoldCard(left, right)]),
    spread('s3', (left, right) => [
      tent({ id: 'arch', left, right, leftReach: 70, rightReach: 70, leftPanel: [20, 180], rightPanel: [20, 180], tab: [30, 170], tabWidth: 8 }),
      tent({ id: 'wall', left, right, leftReach: 55, rightReach: 55, leftPanel: [30, 170], rightPanel: [30, 170], tab: [40, 160], tabWidth: 8 }),
    ]),
  ];
}

export function rowOfTents(id: string, count: number, caliper?: number): Spread {
  const pitch = SIZE[1] / (count + 1);
  return spread(id, (left, right) => Array.from({ length: count }, (_, k) => {
    const top = pitch * (k + 0.5);
    const reach = 20 + 5 * (k % 5);
    return tent({
      id: `${id}-c${k + 1}`, left, right, leftReach: reach, rightReach: reach, leftPanel: [top, top + pitch * 0.7], rightPanel: [top, top + pitch * 0.7],
      tab: [top + 1, top + pitch * 0.7 - 1], tabWidth: 8, ...(caliper === undefined ? {} : { caliper }),
    });
  }));
}

export const fortyCards = (): Spread[] => [7, 7, 7, 7, 6, 6].map((count, k) => rowOfTents(`b${k + 1}`, count));

export function area(polygon: P2[]): number {
  return Math.abs(polygon.reduce((sum, [x, y], k) => { const [nx, ny] = polygon[(k + 1) % polygon.length]!; return sum + x * ny - nx * y; }, 0)) / 2;
}
export function bounds(polygon: P2[]): [number, number, number, number] {
  const xs = polygon.map(([x]) => x);
  const ys = polygon.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
