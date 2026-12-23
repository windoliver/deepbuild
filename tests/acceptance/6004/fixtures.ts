import type { Bark, Graph, Node } from './graph.ts';

export const TRUST = 0;
export const KEY = { promise: 101, refuse: 102, favour: 103, onward: 111, waver: 112, trusted: 113 } as const;
const node = (speaker: number, line: number, more: Partial<Node> = {}): Node => ({ speaker, line, length: 1, ...more });

export function trustGraph(): Graph {
  const trusted = [{ value: TRUST, cmp: 'ge' as const, to: 2 }];
  return {
    speakers: [{ name: 1 }, { name: 2 }, { name: 3 }],
    values: [{ min: 0, max: 10, start: 1 }],
    starts: [0],
    nodes: [
      node(0, 10, { next: 1 }),
      node(1, 11, {
        choices: [
          { text: KEY.promise, then: [{ value: TRUST, op: 'set', by: 2 }, { objective: 3, to: 'open' }], to: 2 },
          { text: KEY.refuse, to: 7 },
          { text: KEY.favour, when: trusted, to: 8 },
        ],
      }),
      node(2, 12, { next: 3 }),
      node(0, 13, {
        choices: [
          { text: KEY.onward, to: 4 },
          { text: KEY.waver, to: 5 },
          { text: KEY.trusted, when: trusted, to: 6 },
        ],
      }),
      node(1, 14, { next: 9 }),
      node(1, 15, { next: 9 }),
      node(2, 16, { next: 9 }),
      node(0, 17),
      node(0, 18),
      node(2, 19),
      node(1, 20),
      node(1, 21),
    ],
    barks: [{ situation: 1, speaker: 1, lines: [10, 11], priority: 10, cooldown: 0.5 }],
    objectives: [
      { source: { node: 0 }, hint: 201 },
      { source: { speaker: 0 }, hint: 202 },
      { source: { speaker: 1 }, hint: 203 },
      { source: { speaker: 2 }, hint: 204 },
    ],
    endings: [],
  };
}

const lineNodes = (count: number, first: number): Node[] => Array.from({ length: count }, (_, i) => node(0, first + i));
function barkGraph(barks: Bark[], nodes: Node[], starts: number[] = []): Graph {
  return { speakers: [{ name: 1 }], values: [], starts, nodes, barks, objectives: [], endings: [] };
}

export const SPEECH = { line: 10, urgent: 11, idle: 12, urgentKind: 1, idleKind: 2 } as const;
export function interruptedGraph(): Graph {
  return barkGraph([
    { situation: SPEECH.urgentKind, speaker: 0, lines: [1], priority: 200, cooldown: 0, wait: 4 },
    { situation: SPEECH.idleKind, speaker: 0, lines: [2], priority: 50, cooldown: 0, wait: 1 },
  ], [node(0, SPEECH.line, { length: 4 }), node(0, SPEECH.urgent), node(0, SPEECH.idle)], [0]);
}

export const SIXTEEN = 16;
export function sixteenLineGraph(): Graph {
  return barkGraph([{ situation: 1, speaker: 0, lines: Array.from({ length: SIXTEEN }, (_, i) => i), priority: 1, cooldown: 0 }], lineNodes(SIXTEEN, 10));
}

export const COOLDOWN_S = 10;
export function chattyGraph(): Graph {
  return barkGraph([{ situation: 1, speaker: 0, lines: [0, 1, 2], priority: 1, cooldown: COOLDOWN_S }], lineNodes(3, 10));
}
