import { CONTROL, LOGIC, armyProgram, lockstepDoc, type JsonObject, type JsonValue, type Program } from '../549/fixtures.ts';

export { CONTROL, LOGIC, armyProgram };
export type { JsonObject, JsonValue, Program };

export const RATE = 60;
export const AUTH_TIMEOUT = 5;
export const SERVER_ITEM = 'server';
export const HOST = 'https://server.test/3983';
export const TOKEN = 'deep3983-server-token';
export const WRONG_TOKEN = 'deep3983-not-the-token';
export const TELEPORT_TO = 100_000;

export const DOC = { server: '01JB3983000000000000000001' } as const;

export interface ServerFields {
  host: string;
  max_players: number;
  step_rate?: number;
  snapshot_rate?: number;
  auth?: 'token' | 'none';
  auth_timeout?: number;
  join_in_progress?: boolean;
}

export function serverDoc(program: Program, fields: Partial<ServerFields> = {}): JsonObject {
  const base = lockstepDoc(program, { relay: HOST }, DOC.server);
  const items = { ...(base['items'] as JsonObject) };
  delete items['match'];
  const army = items[LOGIC] as JsonObject;
  items[LOGIC] = { ...army, params: { ...(army['params'] as JsonObject), step_rate: RATE } };
  const params: ServerFields = { host: HOST, max_players: 32, step_rate: RATE, snapshot_rate: 20, auth: 'token', auth_timeout: AUTH_TIMEOUT, join_in_progress: true, ...fields };
  items[SERVER_ITEM] = { id: SERVER_ITEM, name: SERVER_ITEM, order: 'a9000', kind: 'net.server@1', params: params as unknown as JsonObject };
  return { ...base, title: 'An army on one authoritative server', description: 'A piece the #3983 acceptance tests serve to many players.', items };
}

export interface Play { step: number; control: string; value: number }

export function everyFourthStep(player: number, from: number, to: number): Play[] {
  const out: Play[] = [];
  for (let s = from; s < to; s++) if ((s + player) % 4 === 0) out.push({ step: s, control: CONTROL, value: ((7 * s + 3 * player) % 17) - 8 });
  return out;
}

export interface Peer {
  peer: number;
  token: string | null;
  auth_at?: number;
  join_step?: number;
  leave_step?: number;
  plays?: Play[];
}

export function honestPeer(peer: number, steps: number, o: { joinStep?: number; leaveStep?: number } = {}): Peer {
  const from = o.joinStep ?? 0;
  const to = o.leaveStep ?? steps;
  return {
    peer, token: TOKEN, auth_at: 0, join_step: from, ...(o.leaveStep === undefined ? {} : { leave_step: o.leaveStep }),
    plays: everyFourthStep(peer, from + 1, to - 1),
  };
}

export interface Packet { peer: number; step: number; packet: JsonObject }

export const inputPacket = (peer: number, step: number, playerId: number, value: number): Packet =>
  ({ peer, step, packet: { type: 'input', player_id: playerId, entries: [{ control: CONTROL, value }] } });

export const positionPacket = (peer: number, step: number, playerId: number, index: number, value: number): Packet =>
  ({ peer, step, packet: { type: 'position', player_id: playerId, item: LOGIC, array: 'pos', index, value } });
