import { DELAY, FLICKS, LOGIC, NET, RATE, WINDOW, pieceDoc, rally, rulesItem, rulesProgram, type NetFields, type Program } from '../551/fixtures.ts';
import type { JsonObject, JsonValue } from '../549/helpers.ts';

export { DELAY, FLICKS, LOGIC, NET, RATE, WINDOW, rally };
export type { JsonObject, JsonValue, Program };

const ulid = (k: number): string => `01JB281D${String(k).padStart(18, '0')}`;
export const DOC = { paddle: ulid(1), trio: ulid(2), eight: ulid(3), chat: ulid(4), notes: ulid(5), essay: ulid(6), lagging: ulid(7) } as const;
export const STEP_MS = 1000 / RATE;
export const STEP_FLICKS = FLICKS / RATE;
export const UNJOINED_RELAY = 'https://relay.test/281';

export const programs = (): Program[] => [rulesProgram()];
export function paddle(id: string, net: NetFields = {}, title?: string): JsonObject {
  return pieceDoc({ id, logic: [rulesItem(rulesProgram())], net: { relay: UNJOINED_RELAY, ...net }, ...(title ? { title } : {}) });
}
export function withText(document: JsonObject, controls: Record<string, number>): JsonObject {
  const text = Object.fromEntries(Object.entries(controls).map(([id, maxBytes]) => [id, { kind: 'text', class: 'document', label: id, role: 'textbox', text: { max_bytes: maxBytes, lines: 'one' } }]));
  return { ...document, controls: { ...(document['controls'] as JsonObject), ...text } };
}
export function withRead(document: JsonObject, read: string): JsonObject {
  const items = document['items'] as JsonObject;
  const logic = items[LOGIC] as JsonObject;
  const params = logic['params'] as JsonObject;
  return { ...document, items: { ...items, [LOGIC]: { ...logic, params: { ...params, reads: [...(params['reads'] as JsonValue[]), read] } } } };
}

export const LAG_READ = 'match.lag';
export const LATENCY_MS = [0, 80, 20] as const;
export const OVERLAY_STEPS = 900;
export const EARLY_STEPS = 120;

export const textOf = (bytes: number, salt: number): string => Array.from({ length: bytes }, (_, i) => String.fromCharCode(97 + ((i * 7 + salt * 13) % 26))).join('');
export interface TextPlay { step: number; control: string; value: string }
export type TextPlays = Record<string, TextPlay[]>;
export const CHAT_BYTES = 900;
export const CHAT_MAX = 1024;
export function chatter(players: number, steps: number): TextPlays {
  return Object.fromEntries(Array.from({ length: players }, (_, p) => [String(p + 1), Array.from({ length: steps }, (_, g) => ({ step: g, control: 'chat', value: textOf(CHAT_BYTES, g * players + p) }))]));
}
export const NOTE_BYTES = 3000;
export const NOTES_AT = 30;
export const bothNotes = (): TextPlays => ({
  1: [{ step: NOTES_AT, control: 'first', value: textOf(NOTE_BYTES, 1) }, { step: NOTES_AT, control: 'second', value: textOf(NOTE_BYTES, 2) }],
});
export const SMALL_FRAME_BYTES = 4096;
export const ESSAY_MAX = 16_384;
