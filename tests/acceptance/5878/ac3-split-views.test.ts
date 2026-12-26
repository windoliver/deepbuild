import { describe, expect, it } from 'vitest';
import { decodePng } from '../467/helpers.ts';
import { CAMERA, DOC, ROWS, ROW_PLACE, SCENE_SIZE, STARTS, scenePiece, type Views } from './fixtures.ts';
import { Script, ac, errorsOf, getEvidence, level, logicOf, none, obj, prebuild, presented, runShow, show, str, useTemp } from './helpers.ts';
import { padPress } from './surface.ts';

prebuild('deep-show');
const temp = useTemp();

const STEPS = 120;
const MOVED = 2;
const PLACES_IN_VIEW = 2;
type Rgb = [number, number, number];
type Pixel = (x: number, y: number) => Rgb;
interface Drawn { hash: string; hashes: Record<number, string>; pixel: Pixel; at: number[] }

function drawn(views: Views): Drawn {
  const what = `the level drawn ${views}`;
  const id = DOC(3);
  const piece = scenePiece(id, { views });
  const s = new Script(id);
  const shown = s.present(piece.doc);
  for (const slot of [0, 1]) padPress(s, slot, 'start', 10 + 4 * slot);
  for (let k = 0; k < MOVED; k++) for (const slot of [0, 1]) padPress(s, slot, 'south', 20 + 10 * k + 4 * slot);
  const logic = s.logic(STEPS);
  const frame = s.evaluate(STEPS - 1, { pixels: true });
  const evidence = temp();
  const replies = runShow(evidence, s, { size: SCENE_SIZE, programs: [piece.program] }, what);
  presented(replies[shown]!, what);
  const run = logicOf(replies[logic]!, what);
  const reply = replies[frame]!;
  const [snapshot] = (reply['snapshots'] ?? []) as { sha256: string }[];
  expect(snapshot, `${what}: a frame is drawn: ${show(reply)}`).toBeTruthy();
  const image = decodePng(getEvidence(evidence, snapshot!.sha256));
  expect([image.width, image.height], `${what}: the frame's size`).toEqual(SCENE_SIZE);
  return {
    hash: str(reply['full_hash'], `${what}: the full-state hash`), hashes: run.hashes, at: level(run, STEPS - 1, 'at'),
    pixel: (x, y) => { const i = (y * image.width + x) * 4; return [image.rgba[i]!, image.rgba[i + 1]!, image.rgba[i + 2]!]; },
  };
}

const HALF = SCENE_SIZE[0] / 2;
const FOCAL = SCENE_SIZE[1] / 2 / Math.tan((CAMERA.fov / 2) * (Math.PI / 180));
const inView = (view: number, dx: number, y: number, z: number): [number, number] => [
  Math.round(view * HALF + HALF / 2 + (FOCAL * dx) / (CAMERA.distance - z)), Math.round(SCENE_SIZE[1] / 2 - (FOCAL * (y - CAMERA.height)) / (CAMERA.distance - z)),
];
const looks = ([r, g, b]: Rgb): string => (g - b > 50 && Math.abs(r - g) < 40 ? 'a lantern' : r - g > 40 ? 'runner 1' : b - r > 60 ? 'runner 2' : 'neither runner nor lantern');

describe(`${ac(3)} each split view follows its own player`, () => {
  it(`${ac(3)} each view's camera holds its own player's runner, view 1 hides the lantern only player 2 may see and view 2 shows its own, and the full-state hashes equal the shared piece's`, () => {
    const split = drawn('split');
    const failures: string[] = [];
    [0, 1].forEach((view) => {
      const player = view + 1;
      const from = STARTS[view]! + MOVED;
      const runner = looks(split.pixel(...inView(view, 0, CAMERA.height, 0)));
      if (runner !== `runner ${player}`) failures.push(`view ${player} holds ${runner} at its middle, not runner ${player}`);
      for (const [i, row] of ROWS.entries()) {
        const dx = row.x - from;
        if (Math.abs(dx) > PLACES_IN_VIEW) continue;
        const sees = (row.seen >> view) % 2 === 1;
        const got = looks(split.pixel(...inView(view, dx, ROW_PLACE.y, ROW_PLACE.z)));
        if ((got === 'a lantern') !== sees) failures.push(`view ${player} ${sees ? 'hides' : 'shows'} lantern ${i}, whose seen column ${sees ? 'shows it to' : 'hides it from'} player ${player}; it draws ${got} there`);
      }
    });
    none(failures, 'the two split views');
    expect(split.at, 'both runners moved, so a camera left at the start shows its runner off its middle').toEqual(STARTS.map((x) => x + MOVED));

    const shared = drawn('shared');
    expect(shared.hash, 'the piece drawn shared reaches the full-state hash of the piece drawn split').toBe(split.hash);
    expect(shared.hashes, 'and holds its hash at every checkpoint').toEqual(split.hashes);
  });

  it(`${ac(3)} a logic item that reads match.me is refused at check, naming the item`, () => {
    const id = DOC(3);
    const tries = [[], ['match.me']].map((reads) => {
      const piece = scenePiece(id, { reads });
      const s = new Script(id);
      s.present(piece.doc);
      return runShow(temp(), s, { size: SCENE_SIZE, programs: [piece.program] }, `the level reading ${reads.join() || 'its seats alone'}`)[0]!;
    });
    presented(tries[0]!, 'the level whose logic reads its seats alone');
    expect(tries[1]!['outcome'], 'the level whose logic reads match.me').toBe('refused');
    const naming = errorsOf(tries[1]!).filter((i) => ((i['ids'] ?? []) as string[]).includes('level') && show(obj(i, 'the issue'), 4000).includes('match.me'));
    expect(naming.length, `an issue names the item level and match.me: ${show(errorsOf(tries[1]!), 2500)}`).toBeGreaterThan(0);
  });
});
