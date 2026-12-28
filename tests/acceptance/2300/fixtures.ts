import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { I, REPO, logicModule, putEvidence, sha256, type JsonObject, type Program } from './helpers.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #2300 acceptance tests.' };
export const SEED = 2300;
export const PAGE: [number, number] = [480, 240];

export const CONTROL = 'initials';
export const ROWS = ['ABC', 'DEF'];
export const LONG_ROWS = ['ABCDEFGHIJKLMNOP', 'QRSTUVWXYZ012345'];
export const GRID_ROWS = [
  'ABCDEFGHIJKLMNOP',
  'QRSTUVWXYZ012345',
  'abcdefghijklmnop',
  'qrstuvwxyz6789!?',
  'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏ',
  'ÑÒÓÔÕÖØÙÚÛÜÝàáâã',
  'äåæçèéêëìíîïñòóô',
  'õöøùúûüýÿ#$%&*+=',
];
export const ROW_17 = 'ABCDEFGHIJKLMNOPQ';
export const ROWS_WITH_17 = GRID_ROWS.map((r, i) => (i === 2 ? ROW_17 : r));

export const ECHO_WRITES_AT = 4096;
export const ECHO_WORDS = 6;
export function echoProgram(): Program {
  const step: number[] = [];
  for (let i = 0; i < ECHO_WORDS; i++) step.push(...I.i32(ECHO_WRITES_AT + 4 * i), ...I.i32(4 * i), ...I.load(0), ...I.store(0));
  return logicModule('echo', 0, ECHO_WRITES_AT, step);
}

export interface PadControl { id?: string; label?: string; maxBytes?: number; rows: string[] }
export const textControl = (c: PadControl): JsonObject => ({
  kind: 'text', class: 'document', label: c.label ?? 'Initials', role: 'textbox', text: { max_bytes: c.maxBytes ?? 16, lines: 'one' }, pad: { rows: c.rows },
});

function camera2d(): JsonObject {
  return { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
}

export interface DocParts { control: PadControl; echo?: Program; items?: JsonObject[]; look?: string }
export function padDoc(id: string, p: DocParts): JsonObject {
  const control = p.control.id ?? CONTROL;
  const items: JsonObject[] = [camera2d(), ...(p.items ?? [])];
  const assets: JsonObject = {};
  if (p.echo) {
    items.push({ id: 'echo', kind: 'logic@1', name: 'Logic echo', order: 'a9', params: { program: p.echo.sha, step_rate: 60, reads: [control], writes: { head: { type: 'i32', count: ECHO_WORDS } } } });
    assets['echo_program'] = { sha256: p.echo.sha, license: LICENSE };
  }
  if (p.look) assets[NO_FALLBACK_LOOK] = { sha256: p.look, license: { id: 'Apache-2.0', terms: 'The repository\'s own look, renamed.', shareable: true, credit: 'The clean look, with no fallback faces.' } };
  return {
    format: 1, id, profile: 'figure', title: `#2300 ${id}`, description: `The #2300 acceptance tests' document ${id}.`, size: PAGE, seed: SEED, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', ...(p.echo ? { logic: '^1' } : {}) } },
    ...(p.look ? { look: { asset: `${NO_FALLBACK_LOOK}@1`, theme: 'light' } } : {}),
    controls: { [control]: textControl(p.control) },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    assets,
  };
}

export function withEcho(evidence: string): Program {
  const echo = echoProgram();
  putEvidence(evidence, echo.bytes);
  return echo;
}

export const NO_FALLBACK_LOOK = 'no-fallback-2300';
export function putNoFallbackLook(evidence: string): string {
  const clean = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as JsonObject;
  const bytes = Buffer.from(JSON.stringify({ ...clean, id: NO_FALLBACK_LOOK, description: 'The clean look with no fallback faces: the #2300 acceptance tests\' look.', fallback: [] }));
  putEvidence(evidence, bytes);
  return sha256(bytes);
}

export const NICK = 'nick';
export const NAMEPLATE = 'nameplate';
export const E_ACUTE = 'é';
export type Face = 'hebrew' | 'body';
export function nameplateDoc(look: string, face: Face): JsonObject {
  const widest = face === 'hebrew' ? 'שששששש' : 'WWWWWW';
  return padDoc(`nameplate-${face}`, {
    control: { id: NICK, label: 'Nickname', rows: [E_ACUTE] },
    look,
    items: [{
      id: NAMEPLATE, kind: 'text@1', name: 'Nameplate', order: 'a1', at: { pos: [16, 40, 0] },
      params: { text: { entry: NICK, player: 1, widest }, font: face, size: 16, box: { w: 240, h: 24 }, max_lines: 1, overflow: 'ellipsis' },
    }],
  });
}
