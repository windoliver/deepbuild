import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, appDriven, cleanUpAfterTheFile, hubShowing, inputsSent, keyOf, onAScreenThatDraws, press, release, sentText, shownToTheApp, stopHub, useApp, type JsonObject } from '../5805/helpers.ts';

const DOC = '01JB65191AMP00000000000001';
const RECT: [number, number, number, number] = [0, 0, 640, 360];
const WINDOW: [number, number] = [640, 360];
const FOCUS_MS = 1000;
const BEFORE_MS = 1500;
const KEY_MS = 2000;
const AFTER_MS = 3500;

const app = useApp();
cleanUpAfterTheFile();

const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

const lamp: JsonObject = {
  format: 1, profile: 'figure', title: 'A lamp a key lights', description: 'A figure whose lamp a key lights.',
  size: [640, 360], seed: 6519, camera: 'cam', transport: { span: '12s', frame_rate: [60, 1] },
  requires: { modules: { input: '^1', marks2d: '^1' } },
  controls: {
    moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: { jump: { keys: ['Space'] } } },
    lamp: { kind: 'press', class: 'document', label: 'Lamp', role: 'button', default: 0, keys: { l: 1 } },
  },
  items: {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } },
    field: { id: 'field', kind: 'rect@1', name: 'Field', order: 'a1', params: { box: [0, 0, 640, 360], paint: { fill: { role: 'muted' } } }, adjust: { opacity: 0.3 } },
    glow: { id: 'glow', kind: 'circle@1', name: 'Glow', order: 'a2', at: { pos: [320, 180, 0] }, params: { center: [0, 0], r: 60, paint: { fill: { role: 'accent' } } } },
  },
  drivers: { lit: { target: 'items/glow/adjust/opacity', expr: 'v', vars: { v: 'controls/lamp/value' } } },
};

describe('the lamp page in the real app window, before and after L', () => {
  it('captures the lamp before and after L and says whether the app sent the key', async (ctx) => {
    const bin = app();
    await onAScreenThatDraws(ctx, bin);
    const side = process.env['ROVER_6519_SIDE'] ?? 'unnamed';
    const out = process.env['ROVER_6519_OUT'] ?? join(REPO, 'rover-6519-out');
    mkdirSync(out, { recursive: true });
    const hub = await hubShowing(DOC, RECT);
    try {
      const shown = await shownToTheApp(hub, DOC, lamp);
      const report = await appDriven(ctx, bin, { hub, window: WINDOW, runMs: AFTER_MS + 1000, shown, inputs: [press(FOCUS_MS, [320, 180]), release(FOCUS_MS + 30, [320, 180]), keyOf(KEY_MS, 'KeyL', 'down'), keyOf(KEY_MS + 100, 'KeyL', 'up')], captureMs: [BEFORE_MS, AFTER_MS] });
      const captured = report.frames.filter((f) => f.capture !== null);
      const pictures = captured.map((f, k) => {
        const file = join(out, `lamp-${side}-${k === 0 ? 'before' : 'after'}.png`);
        copyFileSync(f.capture!, file);
        return { at_ms: Math.round(f.atMs), file: `lamp-${side}-${k === 0 ? 'before' : 'after'}.png`, sha256: sha(readFileSync(file)) };
      });
      const keys = inputsSent(report).filter((s) => s.call['event'] !== undefined && (s.call['event'] as JsonObject)['type'] === 'key');
      const reading = { side, page: 'lamp', layer_keys: (shown.presented['layers'] as JsonObject[]).find((l) => String(l['doc']).toLowerCase() === DOC.toLowerCase())?.['keys'] ?? null, key_calls_sent: keys.length, inputs_sent: sentText(report), pictures, picture_changed: pictures.length === 2 && pictures[0]!.sha256 !== pictures[1]!.sha256 };
      writeFileSync(join(out, `lamp-${side}.json`), `${JSON.stringify(reading)}\n`);
      console.log(`LAMP ${JSON.stringify(reading)}`);
      expect(pictures.length, 'the app captured the window before and after L').toBe(2);
    } finally {
      await stopHub(hub);
    }
  }, TIMEOUT);
});
