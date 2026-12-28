import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, AO_DEFAULTS, ENLARGED, REPO, TASTE_CRITERION, TIMEOUT, darkestCorner, decodePng, drawn, encodePng, enlarge, enlargedProblems, frameAt, git, inconclusive, look, mainBin, namedFile, none,
  requireReferenceGpu, room, sha256, useGpuBin, useOut, writeJson,
  type Corner, type Image, type JsonObject, type JsonValue,
} from './helpers.ts';

const after = useGpuBin();
const out = useOut();
const SHOTS = join(REPO, 'docs', 'evidence', '2704');
const TASTE = join(REPO, 'tests', 'acceptance', '2704', 'TASTE.json');
const SCENES = ['room', 'castle'] as const;
const DRAWN_BY = ['main', 'after'] as const;
type Scene = (typeof SCENES)[number];
const NAMES = SCENES.flatMap((scene) => DRAWN_BY.flatMap((by) => [`${scene}-${by}.png`, `${scene}-${by}-corner.png`]));
const ROOM_ROLES: Record<string, [number, number, number]> = { floor: [150, 150, 150], wall: [176, 176, 176], card: [210, 200, 190] };
const DARKENED = 100;

function pictures(bin: string, dir: string, tree: string, by: string, ao: JsonObject | 'none'): Record<Scene, Buffer> {
  const roomDoc = writeJson(dir, `room-${by}.json`, room(`room-2704-${by}`, 'both'));
  const castleDoc = join(tree, 'packs', 'examples', 'castle.json');
  const castle = JSON.parse(readFileSync(castleDoc, 'utf8')) as JsonObject;
  const castleLook = JSON.parse(readFileSync(join(tree, 'packs', 'examples', 'castle.look.json'), 'utf8')) as JsonObject;
  const [r, c] = drawn(bin, dir, [
    { call: 'view3d', doc: roomDoc, look: look('ao-2704-room', ROOM_ROLES, { ao }), size: [640, 480], frames: 1, targets: ['final'], capture: [0] },
    { call: 'view3d', doc: castleDoc, look: { ...castleLook, ao }, size: castle['size'] as JsonValue, packs: [join(tree, 'packs', 'composites-1.0.0')], frames: 1, targets: ['final'], capture: [0] },
  ]);
  const png = (reply: JsonObject, what: string): Buffer => namedFile(dir, frameAt(reply, 0, what).raw['final'] as string, 'png', what);
  return { room: png(r!, `${by}: the room`), castle: png(c!, `${by}: the castle`) };
}
const asPng = (image: Image): Buffer => encodePng(image.width, image.height, (x, y) => {
  const o = (y * image.width + x) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!];
});
function keep(name: string, bytes: Buffer): string {
  const file = join(SHOTS, name);
  if (!existsSync(file) || sha256(readFileSync(file)) !== sha256(bytes)) writeFileSync(file, bytes);
  return sha256(bytes);
}

describe(`${AC[6]} the castle and #418's room with ao at its defaults, as main draws them and after, each with one corner enlarged four times, and the one taste call on them`, () => {
  it(`${AC[6]} the check run takes the castle and #418's room as main draws them and after the change from the renderer's own output, each with one corner enlarged four times, every after-picture differs from main's, and the recorded taste call on exactly those says the corners read clean; without it the run is INCONCLUSIVE, never PASS`, async () => {
    await requireReferenceGpu();
    const dir = out();
    const main = await mainBin();
    const drawnAs = {
      main: pictures(main.bin, dir, main.tree, 'main', AO_DEFAULTS),
      after: pictures(after.bin(), dir, REPO, 'after', AO_DEFAULTS),
    };
    const unshaded = pictures(main.bin, dir, main.tree, 'main-unshaded', 'none');
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const corners = {} as Record<Scene, Corner>;
    for (const scene of SCENES) {
      const { corner, darker } = darkestCorner(decodePng(drawnAs.main[scene]), decodePng(unshaded[scene]));
      expect(darker, `the ${scene}'s corner, ${corner.width} × ${corner.height} at (${corner.x}, ${corner.y}), holds occlusion as main draws it: pixels ao darkens by 2 of 255 or more`).toBeGreaterThanOrEqual(DARKENED);
      corners[scene] = corner;
      for (const by of DRAWN_BY) {
        const picture = decodePng(drawnAs[by][scene]);
        hashes[`${scene}-${by}.png`] = keep(`${scene}-${by}.png`, drawnAs[by][scene]);
        hashes[`${scene}-${by}-corner.png`] = keep(`${scene}-${by}-corner.png`, asPng(enlarge(picture, corner)));
        none(enlargedProblems(picture, corner, decodePng(readFileSync(join(SHOTS, `${scene}-${by}-corner.png`)))), `docs/evidence/2704/${scene}-${by}-corner.png is the renderer's own pixels of that corner, each repeated ${ENLARGED} × ${ENLARGED}`);
      }
    }
    const listed = NAMES.map((n) => `  docs/evidence/2704/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[6]}: pictures written from this run's pixels (main = ${main.commit.slice(0, 8)}, after = ${git(['rev-parse', '--short', 'HEAD']).stdout.trim()}); the corners enlarged: ${SCENES.map((s) => `${s} ${corners[s].width} × ${corners[s].height} at (${corners[s].x}, ${corners[s].y})`).join(', ')}\n${listed}`);
    for (const scene of SCENES) expect(hashes[`${scene}-after.png`], `the ${scene} with ao at its defaults draws differently after the change than on main`).not.toBe(hashes[`${scene}-main.png`]);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/2704/TASTE.json (README: the taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed), 'TASTE.json is an object').toBe(true);
    const call = parsed as Record<string, JsonValue>;
    expect(call['issue'], 'TASTE.json: issue').toBe(2704);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(TASTE_CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call, and on whose delegation').toBe(true);
    expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(call['when']) && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const maker = call['maker'];
    const made = typeof maker === 'object' && maker !== null && !Array.isArray(maker) ? Object.keys(maker) : [];
    expect(made.length === 1 && ['person', 'agent'].includes(made[0]!), 'TASTE.json: maker, a person or an agent, as the taste lane reads it').toBe(true);
    const recorded = call['screenshots'];
    expect(typeof recorded === 'object' && recorded !== null && !Array.isArray(recorded), 'TASTE.json: screenshots, by name').toBe(true);
    const shots = recorded as Record<string, JsonValue>;
    expect(Object.keys(shots).sort(), 'TASTE.json names the eight pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => shots[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(shots[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the corners don't read clean${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC[6]}: taste call recorded by ${String(call['who'])} at ${String(call['when'])}: the corners read clean`);
  }, 2 * TIMEOUT);
});
