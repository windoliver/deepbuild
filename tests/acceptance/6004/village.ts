import type { Graph, Node } from './graph.ts';

export const SIZE = 9;
export const HERO: [number, number] = [4, 4];
export const SPEAKERS: { cell: [number, number]; start: number }[] = [
  { cell: [1, 1], start: 2 }, { cell: [7, 1], start: 13 }, { cell: [4, 7], start: 20 }, { cell: [7, 6], start: 27 }, { cell: [1, 5], start: 34 },
];
export const OPENING = 0;
export const LETTER = 0, BELL = 1, TALKS = 2;
export const SMITH_START = 13, HANDING_OVER = 21, HANDED_OVER = 22, LAST_CHOICE = 7, BELL_NODE = 10, BELL_ENDING = 2, LETTER_OBJECTIVE = 1;
export const VILLAGE = { nodes: 40, endings: 3, speakers: 5 } as const;

export interface Planted { smithNeverRings?: boolean; letterOpensNothing?: boolean }
export function villageGraph(planted: Planted = {}): Graph {
  const say = (speaker: number, more: Partial<Node> = {}): Omit<Node, 'line'> => ({ speaker, length: 0.5, ...more });
  const talked = { value: TALKS, op: 'add' as const, by: 1 };
  const bye = (text: number): { text: number; to: 'end' } => ({ text, to: 'end' });
  const nodes: Omit<Node, 'line'>[] = [
    say(0, { then: [{ objective: 0, to: 'open' }], next: 1 }),
    say(0),
    say(0, {
      choices: [
        { text: 1001, when: [{ value: LETTER, cmp: 'eq', to: 0 }], to: 3 },
        { text: 1002, to: 6 },
        { text: 1003, when: [{ value: LETTER, cmp: 'eq', to: 2 }, { value: TALKS, cmp: 'ge', to: 8 }], to: LAST_CHOICE },
        bye(1004),
      ],
    }),
    say(0, { then: [{ value: LETTER, op: 'set', by: 1 }, { objective: 0, to: 'done' }], next: 4 }),
    say(0, { next: 5 }),
    say(0),
    say(0, { choices: [{ text: 1011, to: 11 }, { text: 1012, to: 12 }] }),
    say(0, {
      choices: [
        { text: 1021, to: 8 },
        { text: 1022, to: 9 },
        { text: 1023, when: [{ value: BELL, cmp: 'eq', to: 1 }], to: BELL_NODE },
      ],
    }),
    say(0, { ending: 0 }),
    say(0, { ending: 1 }),
    say(0, { ending: BELL_ENDING }),
    say(0),
    say(0),
    say(1, {
      then: planted.smithNeverRings ? [talked] : [talked, { value: BELL, op: 'set', by: 1 }],
      choices: [{ text: 1101, to: 14 }, { text: 1102, to: 16 }],
    }),
    say(1, { next: 15 }),
    say(1),
    say(1, { next: 17 }),
    say(1, { choices: [{ text: 1111, to: 18 }, { text: 1112, to: 19 }] }),
    say(1),
    say(1),
    say(2, {
      then: [talked],
      choices: [{ text: 1201, when: [{ value: LETTER, cmp: 'eq', to: 1 }], to: HANDING_OVER }, { text: 1202, to: 24 }, bye(1203)],
    }),
    say(2, {
      choices: [
        { text: 1211, then: [{ value: LETTER, op: 'set', by: 2 }, { objective: LETTER_OBJECTIVE, to: 'done' }], to: HANDED_OVER },
        { text: 1212, to: 23 },
      ],
    }),
    say(2),
    say(2),
    say(2, { next: 25 }),
    say(2, { next: 26 }),
    say(2),
    say(3, { then: [talked], choices: [{ text: 1301, to: 28 }, { text: 1302, to: 30 }] }),
    say(3, { next: 29 }),
    say(3),
    say(3, { next: 31 }),
    say(3, { choices: [{ text: 1311, to: 32 }, { text: 1312, to: 33 }] }),
    say(3),
    say(3),
    say(4, { then: [talked], choices: [{ text: 1401, to: 35 }, { text: 1402, to: 37 }] }),
    say(4, { next: 36 }),
    say(4),
    say(4, { choices: [{ text: 1411, to: 38 }, { text: 1412, to: 39 }] }),
    say(4),
    say(4),
  ];
  return {
    speakers: SPEAKERS.map((_, i) => ({ name: 900 + i })),
    values: [{ min: 0, max: 2, start: 0 }, { min: 0, max: 1, start: 0 }, { min: 0, max: 1000, start: 0 }],
    starts: [OPENING, ...SPEAKERS.map((s) => s.start)],
    nodes: nodes.map((n, i) => ({ ...n, line: 100 + i })),
    barks: [],
    objectives: [
      { source: { speaker: 0 }, hint: 301, opens: [LETTER_OBJECTIVE] },
      { source: { speaker: 2 }, hint: 302, opens: planted.letterOpensNothing ? [] : [2] },
      { source: { speaker: 0 }, hint: 303 },
    ],
    endings: [401, 402, 403],
  };
}
