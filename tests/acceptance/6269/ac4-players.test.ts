import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Chrome, Server } from '../172/helpers.ts';
import { AC, REPO, TIMEOUT, blocked, caught, committed, lift, none, standingFaults, tempFolder, valuesReading, type Obj, type Reading } from './helpers.ts';
import { STANDING_CAR } from './player-document.ts';

const DIST = 'crates/deep-player/web/dist';
const OLD_GAME2D = 'c0cae9f976d11e5c22ad58c0db3ffc51e063c8dd';
const sets = (JSON.parse(readFileSync(join(REPO, DIST, 'sets.json'), 'utf8')) as Obj)['sets'] as Record<string, { modules: string[]; wasm: { sha256: string } }>;
const holding = Object.keys(sets).filter((name) => sets[name]!.modules.includes('physics'));
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

let chrome: Chrome | undefined;
const servers: Server[] = [];
beforeAll(() => {
  const laid = spawnSync(process.execPath, [join(REPO, 'scripts', 'player-sets.mjs')], { cwd: REPO, encoding: 'utf8' });
  if (laid.status !== 0) blocked(`node scripts/player-sets.mjs lays no recorded set: ${laid.stdout}${laid.stderr}`);
}, TIMEOUT);
afterAll(async () => { for (const server of servers.splice(0)) await server.stop(); await chrome?.close(); }, TIMEOUT);

async function firstTwoSteps(lay: (folder: string) => void): Promise<[Reading, Reading]> {
  const folder = tempFolder('player');
  lay(folder);
  const files = [JSON.stringify(STANDING_CAR), '{"entries":[]}'].map((text) => ({ text, sha: sha256(Buffer.from(text)) }));
  for (const file of files) writeFileSync(join(folder, file.sha), file.text);
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Standing car</title>');
  const server = new Server();
  servers.push(server);
  const origin = await server.start(folder);
  chrome ??= await Chrome.open();
  const tab = await chrome.open(`${origin}/`);
  const [document, track] = files.map((file) => file.sha);
  const probes = await tab.evaluate<Obj[]>(`(async () => {
    const glue = await import('${origin}/player.js');
    await glue.default({ module_or_path: '${origin}/player_bg.wasm' });
    const player = new glue.Player();
    for (const sha of ['${document}', '${track}']) player.add_file(sha, new Uint8Array(await (await fetch('${origin}/' + sha)).arrayBuffer()));
    player.load('${document}', '${track}', '[]');
    return [0, 1 / 120].map((seconds) => { player.frame(seconds); return JSON.parse(player.probe()); });
  })()`, TIMEOUT);
  expect(probes.map((probe) => probe['step']), 'the player stands at steps 0 and 1').toEqual([0, 1]);
  return [valuesReading(probes[0]!['values']), valuesReading(probes[1]!['values'])];
}

it(`${AC[4]} every player that holds physics has the wheels of a car that stands on its springs on the road in the first frame, in headless Chrome`, async () => {
  expect(holding, 'the sets that hold physics').toEqual(expect.arrayContaining(['game2d', 'full']));
  const faults: string[] = [];
  for (const name of holding) {
    const [at0, at1] = await firstTwoSteps((folder) => {
      for (const file of ['player.js', 'player_bg.wasm']) copyFileSync(join(REPO, DIST, name, file), join(folder, file));
      expect(sha256(readFileSync(join(folder, 'player_bg.wasm'))), `${name} is the player sets.json records`).toBe(sets[name]!.wasm.sha256);
    });
    faults.push(...standingFaults(at0, at1).map((fault) => `${name}: ${fault}`));
  }
  none(faults, 'the first frame of each player that holds physics');
}, TIMEOUT);

it(`${AC[4]} planted: the game2d player as it was at the base commit is caught, each hub 6.2 cm too low in the first frame`, async () => {
  const [at0, at1] = await firstTwoSteps((folder) => {
    for (const file of ['player.js', 'player_bg.wasm']) writeFileSync(join(folder, file), committed(OLD_GAME2D, `${DIST}/game2d/${file}`));
  });
  caught(standingFaults(at0, at1), 'the player the base commit names');
  expect(lift(at0, at1).map((metres) => Math.round(metres * 1000)), 'millimetres each hub rises from step 0 to step 1').toEqual([62, 62, 62, 62]);
}, TIMEOUT);
