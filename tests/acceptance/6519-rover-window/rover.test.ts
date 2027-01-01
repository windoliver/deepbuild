import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, appDriven, cleanUpAfterTheFile, hubShowing, inputsSent, keyOf, onAScreenThatDraws, press, release, sentText, shownToTheApp, stopHub, useApp, type JsonObject } from '../5805/helpers.ts';

const DOC = '01JB6519R0VER0000000000001';
const RECT: [number, number, number, number] = [0, 0, 640, 360];
const WINDOW: [number, number] = [640, 360];
const FOCUS_MS = 1000;
const BEFORE_MS = 1500;
const SPACE_MS = 2000;
const AFTER_MS = 3500;

const app = useApp();
cleanUpAfterTheFile();

const gallery = (file: string): Buffer => execFileSync('git', ['cat-file', 'blob', `HEAD:crates/deep-show/gallery/${file}`], { cwd: REPO, maxBuffer: 1 << 26 });
const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

describe('the rover page in the real app window, before and after Space', () => {
  it('captures the rover before and after Space and says whether the app sent the key', async (ctx) => {
    const bin = app();
    await onAScreenThatDraws(ctx, bin);
    const side = process.env['ROVER_6519_SIDE'] ?? 'unnamed';
    const out = process.env['ROVER_6519_OUT'] ?? join(REPO, 'rover-6519-out');
    mkdirSync(out, { recursive: true });
    const document = JSON.parse(gallery('input_03_rover.json').toString('utf8')) as JsonObject;
    const program = gallery('input_03_rover.wasm');
    const hub = await hubShowing(DOC, RECT);
    try {
      const kept = join(hub.evidence, sha(program).slice(0, 2));
      mkdirSync(kept, { recursive: true });
      writeFileSync(join(kept, sha(program).slice(2)), program);
      const shown = await shownToTheApp(hub, DOC, document);
      const report = await appDriven(ctx, bin, { hub, window: WINDOW, runMs: AFTER_MS + 1000, shown, inputs: [press(FOCUS_MS, [320, 180]), release(FOCUS_MS + 30, [320, 180]), keyOf(SPACE_MS, 'Space', 'down'), keyOf(SPACE_MS + 100, 'Space', 'up')], captureMs: [BEFORE_MS, AFTER_MS] });
      const captured = report.frames.filter((f) => f.capture !== null);
      const pictures = captured.map((f, k) => {
        const file = join(out, `${side}-${k === 0 ? 'before' : 'after'}.png`);
        copyFileSync(f.capture!, file);
        return { at_ms: Math.round(f.atMs), file: `${side}-${k === 0 ? 'before' : 'after'}.png`, sha256: sha(readFileSync(file)) };
      });
      const keys = inputsSent(report).filter((s) => s.call['event'] !== undefined && (s.call['event'] as JsonObject)['type'] === 'key');
      const reading = { side, layer_keys: (shown.presented['layers'] as JsonObject[]).find((l) => String(l['doc']).toLowerCase() === DOC.toLowerCase())?.['keys'] ?? null, key_calls_sent: keys.length, inputs_sent: sentText(report), pictures, picture_changed: pictures.length === 2 && pictures[0]!.sha256 !== pictures[1]!.sha256 };
      writeFileSync(join(out, `${side}.json`), `${JSON.stringify(reading)}\n`);
      console.log(`ROVER ${JSON.stringify(reading)}`);
      expect(pictures.length, 'the app captured the window before and after Space').toBe(2);
    } finally {
      await stopHub(hub);
    }
  }, TIMEOUT);
});
