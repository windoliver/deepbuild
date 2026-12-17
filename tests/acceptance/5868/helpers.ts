import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestContext } from 'vitest';
import {
  appShowing, FIXTURES as FIXTURES_3517, hubShowing, screenScale, shownWithItsRenderBack, slotSize, stopHub, type Box, type Size, type Staged,
} from '../3517/helpers.ts';
import { windowAgainstRenderBack, type Finding, type Stage } from '../3807/helpers.ts';

export const AC1 = 'AC1 #5868.26815fa8';
export const AC2 = 'AC2 #5868.0fca3096';

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): string => join(HERE, 'fixtures', name);
const docId = (n: number): string => `01JB5868D${String(n).padStart(17, '0')}`;

const SIZE: Size = [320, 240];
const IN_THE_WINDOW: Box = [0, 0, 320, 240];
const BESIDE_THE_WINDOW: Box = [320, 0, 320, 240];
const RUN_MS = 8_000;
const CAPTURE_MS = 6_000;

export interface Shown { name: string; doc: string; file: string; panel: string; rect: Box }

const LOOK_BOX: Shown = { name: 'the box in the brick look', doc: docId(1), file: join(FIXTURES_3517, 'look-box.json'), panel: 'look', rect: BESIDE_THE_WINDOW };
export const OVERLAYS: Shown = { name: 'the look-less view with overlays', doc: docId(2), file: fixture('overlays.json'), panel: 'overlays', rect: IN_THE_WINDOW };
export const ROLE_BOX: Shown = { name: 'the look-less box filled in accent', doc: docId(3), file: fixture('role-box.json'), panel: 'paint', rect: IN_THE_WINDOW };

export interface Session { look: Staged; overlays: Stage; roleBox: Stage }

export async function oneSessionAfterTheLook(ctx: TestContext, bin: string): Promise<Session> {
  const size = slotSize(SIZE, IN_THE_WINDOW, await screenScale(ctx, bin));
  const shown = [LOOK_BOX, OVERLAYS, ROLE_BOX];
  const hub = await hubShowing(shown.map((s) => ({ doc: s.doc, panel: s.panel, rect: s.rect })), [readFileSync(join(FIXTURES_3517, 'brick.look.json'))]);
  const look = await shownWithItsRenderBack(hub, LOOK_BOX.doc, LOOK_BOX.file, { size }, LOOK_BOX.name);
  const overlays = await shownWithItsRenderBack(hub, OVERLAYS.doc, OVERLAYS.file, { size }, OVERLAYS.name);
  const roleBox = await shownWithItsRenderBack(hub, ROLE_BOX.doc, ROLE_BOX.file, { size }, ROLE_BOX.name);
  await stopHub(hub);
  return { look, overlays: { ...overlays, hub }, roleBox: { ...roleBox, hub } };
}

export async function paintedAfterTheLook(ctx: TestContext, bin: string, session: Session, which: Stage, shown: Shown, planted?: string): Promise<Finding[]> {
  const report = await appShowing(ctx, bin, {
    hub: which.hub, window: SIZE, runMs: RUN_MS, revisions: [session.look.p, which.p], captureMs: [CAPTURE_MS], ...(planted ? { planted } : {}),
  });
  return windowAgainstRenderBack(report, which, `${shown.name}, shown after the box in the brick look`, planted ? `planted ${planted}` : 'the app');
}
