import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { Server, secondsOf, type Chrome, type Probe } from '../172/helpers.ts';
import { DOC, INSTALLED_GALLERY, arr, corpusRun, obj, present, putEvidence, runFor, runShow, sha256, show, str, type JsonObject, type JsonValue } from '../945/helpers.ts';
import { asViewer, physicsGallery, temp, world } from '../1075/helpers.ts';

export const AC = { 1: 'AC1 #5832.1c8f4495', 2: 'AC2 #5832.41b7133e', 3: 'AC3 #5832.093445c5' } as const;
export const WON = 'game.won';
export const BRICKS = 'game.bricks';
export const FERRY = 'physics_01_ferry';
export const BREAKOUT = 'physics_04_breakout';
export const ONE_SECOND = 60;
export const BREAKOUT_STEPS = [300, 600] as const;
export const DROPS = [{ height: 0.6, drop: '0.6 m', won: 1 }, { height: 60, drop: '60 m', won: 0 }] as const;
const BALL_RADIUS = 0.2;

export interface Piece { name: string; document: JsonObject; programs: Buffer[] }

function installed(name: string): Piece & { hash: string } {
  const bytes = readFileSync(join(INSTALLED_GALLERY, `${name}.json`));
  const document = obj(JSON.parse(bytes.toString('utf8')) as JsonValue, `the installed ${name}'s document`);
  const program = readFileSync(join(INSTALLED_GALLERY, `${name}.wasm`));
  const game = obj(obj(document['items'], `${name}'s items`)['game'], `${name}'s logic item game`);
  expect(sha256(program), `the installed ${name}.wasm is the program ${name}'s logic item game names`).toBe(str(obj(game['params'], `${name}'s game.params`)['program'], `${name}'s game.params.program`));
  return { name, document, hash: sha256(bytes), programs: [program] };
}

export function dropPiece(height: number): Piece {
  const ferry = installed(FERRY);
  const game = obj(obj(ferry.document['items'], `${FERRY}'s items`)['game'], `${FERRY}'s logic item game`);
  const centre = BALL_RADIUS + height;
  const document: JsonObject = {
    format: 1, profile: 'scene', title: `Drop: a ball onto a slab from ${height} m`,
    description: `A ball dropped from ${height} m onto a static slab; the logic item reads the world's occurrences and writes won at the ball's first contact with the slab.`,
    size: [320, 180], seed: 1, camera: 'cam', transport: { span: '2s', frame_rate: [60, 1] },
    requires: { modules: { logic: '^1', physics: '^1', scene3d: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', position: [0, 2, 20], target: [0, 2, 0], view_width: 12, near: 0.1, far: 100 } },
      slab: { id: 'slab', kind: 'mark.box@1', name: 'Slab', order: 'a1', params: { size: [12, 1, 2] }, at: { pos: [0, -0.5, 0] } },
      ball: { id: 'ball', kind: 'mark.sphere@1', name: 'Ball', order: 'a2', params: { size: [2 * BALL_RADIUS, 2 * BALL_RADIUS, 2 * BALL_RADIUS] }, at: { pos: [0, centre, 0] } },
      game: { ...game, params: { ...obj(game['params'], `${FERRY}'s game.params`), reads: ['yard.occurrences'] } },
    },
    worlds: {
      yard: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 1, mode: 'dynamic',
        capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 32, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
        contact_materials: { stone: { friction: 0.9, restitution: 0, density: 500 } },
        shapes: { slab: { kind: 'box', half: [6, 0.5, 1] }, ball: { kind: 'sphere', radius: BALL_RADIUS } },
        bodies: {
          ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'stone' }], pose: { pos: [0, centre, 0] } },
          slab: { kind: 'static', shapes: [{ shape: 'slab', contact_material: 'stone' }], pose: { pos: [0, -0.5, 0] } },
        },
        outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
      },
    },
    assets: obj(ferry.document['assets'], `${FERRY}'s assets`),
  };
  return { name: `the drop from ${height} m`, document, programs: ferry.programs };
}

export function appReplies(piece: Piece, calls: JsonObject[], what: string): JsonObject[] {
  const evidence = temp('evidence');
  for (const program of piece.programs) putEvidence(evidence, program);
  const replies = runShow([present(piece.document), ...calls.map((call) => ({ ...call, doc: DOC }))], world({ evidence }), what);
  expect(replies[0]!['outcome'], `${what}: the app presents ${piece.name}: ${show(replies[0], 1500)}`).toBe('presented');
  return replies.slice(1);
}

export function logicArraysAt(reply: JsonObject | undefined, step: number, what: string): JsonObject {
  const logic = obj(reply, `${what}: the logic call`);
  expect(logic['code'], `${what}: the logic call answers, not refuses: ${show(logic, 1500)}`).toBeUndefined();
  expect(logic['trap'] ?? null, `${what}: the logic call runs without a trap`).toBeNull();
  const row = arr(logic['steps'], `${what}: logic.steps`).map((r, k) => obj(r, `${what}: logic.steps[${k}]`)).find((r) => r['step'] === step);
  if (!row) return expect.fail(`${what}: the logic call holds no row of step ${step}`);
  return obj(row['arrays'], `${what}: logic step ${step}'s arrays`);
}

export function exportBundle(piece: Piece, track: JsonObject[] | null, what: string): string {
  const out = join(temp('bundle'), 'web');
  const [exported] = appReplies(piece, [{ call: 'export', out, video: { codec: 'web' }, ...(track ? { track } : {}) }], what);
  expect(exported!['outcome'], `${what}: ${piece.name} exports to the web player: ${show(exported, 1500)}`).toBe('exported');
  return out;
}

export async function playerProbes(chrome: Chrome, bundle: string, steps: readonly number[], what: string): Promise<Probe[]> {
  const server = new Server();
  const origin = await server.start(bundle);
  try {
    const tab = await chrome.open(`${origin}/index.html#t=${secondsOf(steps[0]!)}`);
    try {
      await tab.mustBeReady(`${what}, opened from its link`);
      const probes: Probe[] = [];
      for (const k of steps) probes.push(await tab.seekStep(k, what));
      return probes;
    } finally { await tab.close(); }
  } finally { await server.stop(); }
}

export function breakoutOnItsBot(): { piece: Piece; track: JsonObject[] } {
  const piece = installed(BREAKOUT);
  const what = `${BREAKOUT}'s corpus run`;
  const corpus = corpusRun(world({ gallery: physicsGallery(temp('gallery'), [BREAKOUT]) }), {}, what);
  return { piece, track: asViewer(runFor(corpus, { name: BREAKOUT, hash: piece.hash }, what).bot.track) };
}
