import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  AC, BLUE, GUARDS, ORANGE, REPO, TIMEOUT, arr, fixtureHash, isObject, list, obj, perceptualOf, perceptualOracleBuilt, perceptualWorld, rowOf,
  runOracleLane, show, toolResult, twinOf, writeWorld, type JsonObject, type Picture,
} from './helpers.ts';

const WHITE_ROOM = 'parity/oracle/white-room.scene';
const GUARD_OF_EDIT: Record<string, string> = {
  crush_darkest_tenth: 'crushed_blacks',
  cast_2_delta_e: 'color',
  move_subject_8px: 'silhouette_iou',
  subject_mean_color: 'flip',
  blur_edges_1_5px: 'structure',
};

function shippedWhiteRoom(): JsonObject {
  const fixtures = arr(list()['fixtures'], 'the shipped suite\'s fixtures');
  return obj(fixtures.find((f) => isObject(f) && f['name'] === WHITE_ROOM), `the shipped ${WHITE_ROOM}`);
}
const frameTwins = (row: JsonObject): JsonObject[] => (Array.isArray(row['twins']) ? row['twins'] : []).filter((t): t is JsonObject => isObject(t) && typeof t['frame'] === 'string');

it(`${AC[3]} the shipped white-room fixture is a studio fixture with a square frame, pooled over its subject, carrying a frame twin for each guard`, () => {
  const row = shippedWhiteRoom();
  const perceptual = obj(row['perceptual'], `${WHITE_ROOM}'s perceptual block (${show(row, 900)})`);
  expect(perceptual['pooling']).toBe('subject');
  expect(perceptual['subject']).toBe('subject');
  expect(obj(row['settings'], `${WHITE_ROOM}'s settings`)['resolution']).toEqual([512, 512]);
  const doc = JSON.parse(readFileSync(join(REPO, String(row['document'])), 'utf8')) as JsonObject;
  expect(isObject(obj(doc['items'], 'the white room\'s items')['subject']), 'the white room\'s document holds the item subject').toBe(true);
  expect(frameTwins(row).map((t) => t['frame']).sort()).toEqual(Object.keys(GUARD_OF_EDIT).sort());
}, TIMEOUT);

it(`${AC[3]} each guard's planted twin on the white-room fixture fails on that guard, the twin naming every guard that fails, structure among them for the blurred edges, while the fixture itself passes against its baseline`, () => {
  const shipped = shippedWhiteRoom();
  const document = join(REPO, String(shipped['document']));
  const settings = obj(shipped['settings'], `${WHITE_ROOM}'s settings`);
  const twins = frameTwins(shipped);
  const perceptual = { ...obj(shipped['perceptual'], `${WHITE_ROOM}'s perceptual block`), baseline: { fixture_hash: fixtureHash(JSON.parse(readFileSync(document, 'utf8')), settings), flip: 0, gmsd: 0, delta_e: 0 } };
  const w = perceptualWorld();
  const picture: Picture = { subject: { item: 'subject', box: [128, 128, 384, 384], colors: [ORANGE, BLUE], cell: 32 } };
  writeWorld(w, [{ ...shipped, document, perceptual, twins }], { ours: { [WHITE_ROOM]: picture }, tool: { [WHITE_ROOM]: picture } });
  perceptualOracleBuilt();
  const record = runOracleLane(w);

  const own = toolResult(record, WHITE_ROOM);
  expect(own['verdict'], `the unedited frame holds every guard: ${show(perceptualOf(own, WHITE_ROOM), 1500)}`).toBe('PASS');
  expect(rowOf(record, WHITE_ROOM)['verdict'], `the fixture passes with every twin failing: ${show(rowOf(record, WHITE_ROOM)['twins'], 1500)}`).toBe('PASS');
  for (const t of twins) {
    const entry = twinOf(record, WHITE_ROOM, String(t['name']));
    const guard = GUARD_OF_EDIT[String(t['frame'])];
    const named = arr(entry['guards'], `the ${String(t['name'])} twin's guards`).map(String);
    expect(entry['verdict'], `the ${String(t['frame'])} twin: ${show(entry, 600)}`).toBe('FAIL');
    expect(named, `the ${String(t['frame'])} twin fails on ${guard}`).toContain(guard);
    expect(named, 'the failed guards are named in the guards\' order').toEqual(GUARDS.filter((g) => named.includes(g)));
  }
}, TIMEOUT);
