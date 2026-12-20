import { describe, it } from 'vitest';
import { CARDS_PATH, CARD_PLAYERS } from '../3984/fixtures.ts';
import { secretHandFailures, type Capture } from '../3984/helpers.ts';
import { startDoor, type Door } from '../549/helpers.ts';
import { CARD_STEPS, cardsPiece, tokenOf } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, connectionOf, failsNaming, framesTo, hostClients, liveHost, none, useBuilds, useCertificate, useChildren, useClosers, useHostBuild, useHosts, useTemp,
  visibilityLeak, type HostPlanted,
} from './helpers.ts';

const hostBin = useHostBuild();
const builds = useBuilds({ show: [FULL] });
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useHosts();
useChildren();

async function capturedHands(planted?: HostPlanted): Promise<string[]> {
  const bin = hostBin();
  const show = builds.show();
  const tokens = Array.from({ length: CARD_PLAYERS }, (_, i) => tokenOf(i + 1));
  const at: { door?: Door } = {};
  const live = await liveHost({
    show, hostBin: bin, certs: certs(), temp, closing, tokens, piece: cardsPiece, ...(planted ? { planted } : {}),
    front: async (target) => (at.door = await startDoor(target, certs())),
  });
  const what = `the ${planted ?? 'shipped'} host's secret hands`;
  const rows = await hostClients(show, temp(), live.piece, certs().ca, CARD_STEPS, tokens.map((token) => ({ token })), `${what}: four scripted clients`);
  const f: string[] = [];
  const peers = new Map<number, Capture>();
  for (const r of rows) {
    if (r.player === null) { f.push(`${what}: ${r.token} was not seated (${String(r.code)})`); continue; }
    const frames = framesTo(connectionOf(at.door!, r.token, what), `${what}: player ${r.player}`);
    if (frames.length === 0 || frames.at(-1)!.step - frames[0]!.step < CARD_STEPS - 1) f.push(`${what}: player ${r.player}'s socket carried frames over ${frames.length ? frames.at(-1)!.step - frames[0]!.step + 1 : 0} steps, fewer than ${CARD_STEPS}`);
    peers.set(r.player, { peer: r.player, player: r.player, code: r.code, wire: frames.map((x) => ({ step: x.step, bytes: x.bytes })) });
  }
  const check = await visibilityLeak(show, temp(), live.piece, [...peers.values()].map((c) => ({ player: c.player!, frames: c.wire.map((x) => x.bytes) })), `${what}: visibility_leak on the captured frames`);
  return [...f, ...secretHandFailures({ peers, check, raw: {} }, what)];
}

describe(`${AC[3]} net.visibility_leak reads each frame as it crossed each client's socket on the 4-player secret-hand fixture`, () => {
  it(`${AC[3]} over 1,000 steps the frames captured on the four sockets carry 0 elements a player may not see`, async () => {
    none(await capturedHands(), `${AC[3]}: the shipped host`);
  }, TIMEOUT);

  it(`${AC[3]} the planted host_strips_after_serializing fails, naming the player, ${CARDS_PATH} and the index`, async () => {
    failsNaming(await capturedHands('host_strips_after_serializing'), [/player: \d+/, new RegExp(`array_path: ${CARDS_PATH.replace('.', '\\.')}`), /index: \d+/], `${AC[3]}: the planted host_strips_after_serializing`);
  }, TIMEOUT);
});
