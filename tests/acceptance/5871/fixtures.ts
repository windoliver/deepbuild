import { randomBytes } from 'node:crypto';
import { FLICKS, roomPiece, type JsonObject, type NetFields, type Piece } from '../278/fixtures.ts';

export { HASH_EVERY, roomPlays, type JsonObject, type JsonValue, type Piece } from '../278/fixtures.ts';

const ulid = (k: number): string => `01JB5871D${String(k).padStart(17, '0')}`;
export const DOC = { room: ulid(1), live: ulid(2), proxied: ulid(3), old: ulid(4), decoy: ulid(5) } as const;

export const FIND_LABEL = 'Find a room';
export const SEATS = 8;
export const MIN = 2;
const LIVE_TIMEOUT_S = 120;
const AGREED_STEPS = 600;
export const PLAYED_STEPS = 720;
export const AGREED_HASHES = AGREED_STEPS / 60;
export const OLD_STEPS = 200;

export const DIGEST = {
  'relay@1': 'd1:f7e59eca7fb05b1b6b9478950eab15d8742280914750d66e98932e9e64c0d3c7',
  'relay@2': 'd1:5e69911ed60b4730d2b63a7aa98c8107f920eb5a01fce09dc0880cd243c8b32a',
} as const;
export const FINDS_PER_S = 1;
export const FRAMES_PER_S = 240;
export const FRAME_BYTES = 65_536;

export const ROOMS = 1000;
export const MEMORY_SLACK = 0.05;

export const PLANTED = {
  arrival: 'seats_by_arrival',
  keepsRooms: 'keeps_closed_rooms',
  oldRelay: 'speaks_no_relay3',
  sendsHost: 'net_find_sends_host',
} as const;

export const MODULE_BUMP = 'full,test-logic-version-bump';

export const randomCard = (): string => randomBytes(32).toString('hex');

export function findPiece(id: string, relay: string, o: { title?: string; count?: number } = {}): Piece {
  const net: NetFields & { find: boolean } = { relay, timeout: LIVE_TIMEOUT_S, find: true };
  const piece = roomPiece({ id, net, ...(o.count ? { count: o.count } : {}) });
  if (o.title) piece.doc['title'] = o.title;
  return piece;
}

export function decoyFindPiece(id: string, relay: string): Piece {
  const piece = findPiece(id, relay);
  const controls = piece.doc['controls'] as JsonObject;
  controls['find'] = { kind: 'press', class: 'document', label: FIND_LABEL, role: 'button' };
  piece.doc['tour'] = { keys: { find: [[2, 1], [3, 1]] }, idle_after: 1.4, resume_after: 3.6, loop: true };
  return piece;
}
export const tourFind = (seconds: number): JsonObject => ({ t: Math.round(seconds * FLICKS), seq: 0, control: 'find', value: 1, writer: 'tour', player: 1 });
