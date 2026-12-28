import { LICENSE, putEvidence, type JsonObject } from '../169/helpers.ts';
import { MAZE_WRITES, ROUTE, mazeProgram, routeBot, routeBotProgram } from '../184/programs.ts';

export const MAZE_DOC = '01JD1046P00000000000000001';
export const MAZE = 'maze';
export const ARROW = 'arrow';
export const FRAME_RATE: [number, number] = [30, 1];
export const FILM_SECONDS = 2;
export const FILM_STEPS = FILM_SECONDS * 60;
export const LAST_FRAME = `${FILM_SECONDS * FRAME_RATE[0] - 1}f`;
const SIZE: [number, number] = [320, 180];
const TOUR_PRESSES = ROUTE.slice(0, 3);

const order = (k: number): string => `a${String(k).padStart(4, '0')}`;
const rect = (id: string, box: [number, number, number, number], fill: string, k: number, role: string): JsonObject =>
  ({ id, kind: 'rect@1', name: id, order: order(k), params: { box, paint: { fill: { role: fill } } }, at: { pos: [0, 0, 0] }, role });

export function mazeDocument(evidence: string): JsonObject {
  const program = mazeProgram('clean');
  putEvidence(evidence, program.bytes);
  const [width, height] = SIZE;
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [width / 2, height / 2, 0], view_width: width } },
    rect('back', [0, 0, width, height], 'ground', 1, 'decoration'),
    rect('band', [0, (2 * height) / 3, width, height / 3], 'ink', 2, 'decoration'),
    rect('token', [0, 0, 12, 12], 'accent', 3, 'part'),
    { id: MAZE, kind: 'logic@1', name: MAZE, order: order(4), params: { program: program.sha, step_rate: 60, reads: [ARROW], writes: MAZE_WRITES } },
  ];
  return {
    format: 1, id: MAZE_DOC, profile: 'figure', title: 'A grid maze', size: SIZE, camera: 'cam',
    description: 'A grid maze: each arrow press moves the token one cell, and won holds once it stands on the exit.',
    items: Object.fromEntries(items.map((item) => [String(item['id']), item])),
    requires: { modules: { input: '^1', logic: '^1' } },
    transport: { span: `${FILM_SECONDS}s`, frame_rate: FRAME_RATE },
    controls: { [ARROW]: { kind: 'press', class: 'document', label: 'Arrow', role: 'button', keys: { ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4 } } },
    drivers: {
      across: { target: 'items/token/at/pos/0', expr: '20 + 16 * x', vars: { x: `${MAZE}.cell[0]` } },
      up: { target: 'items/token/at/pos/1', expr: '100 - 16 * y', vars: { y: `${MAZE}.cell[1]` } },
    },
    tour: { keys: { [ARROW]: TOUR_PRESSES.map((press, i) => [0.3 + 0.3 * i, press, 'hold']) }, loop: false, pointer: { show: false } },
    assets: { maze_program: { sha256: program.sha, license: LICENSE } },
  };
}

export const routeBotOfMaze = (): JsonObject => routeBot(routeBotProgram()) as JsonObject;
