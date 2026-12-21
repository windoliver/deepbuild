import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  REPO, appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, flicks, howTheyDiffer, hubShowing, picture, playheadAt, presentationOf,
  renderBackOf, screenScale, slotSize, stopHub, underTheGpuLease, useApp, type JsonObject, type Size,
} from '../../../tests/acceptance/3517/helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const WORK = join(tmpdir(), 'deep-6113-evidence');
const CASTLE = join(REPO, 'packs/examples/storybook-castle.json');
const LOOK = join(REPO, 'packs/examples/storybook-castle.look.json');
const DOCUMENT: Size = [1280, 800];
const WINDOW: Size = [640, 400];
const AT_S = 6;
const SEEK_AT_MS = 500;
const RUN_MS = 6_000;
const CAPTURE_MS = [4_000, 5_000];
const DOC = '01JB6113E00000000000000001';

function castleWithoutItsTrail(): string {
  const doc = JSON.parse(readFileSync(CASTLE, 'utf8')) as JsonObject;
  const items = doc['items'] as JsonObject;
  for (const [id, item] of Object.entries(items)) if ((item as JsonObject)['kind'] === 'particles@1') delete items[id];
  const file = join(WORK, 'storybook-castle-no-trail.json');
  writeFileSync(file, `${JSON.stringify(doc, null, 1)}\n`);
  return file;
}

async function windowAtSixSeconds(ctx: TestContext, name: string, file: string, scale: number): Promise<JsonObject> {
  const size = slotSize(DOCUMENT, [0, 0, WINDOW[0], WINDOW[1]], scale);
  const hub = await hubShowing([{ doc: DOC, panel: 'p0', rect: [0, 0, WINDOW[0], WINDOW[1]] }], [readFileSync(LOOK)]);
  const reply = await deepShow(hub, DOC, file, { t: `${AT_S}s`, size });
  const back = renderBackOf(hub, reply, size, `${name}: render-back`);
  const backFile = join(WORK, `${name}-render-back.png`);
  writeFileSync(backFile, back.bytes);
  const shown = await presentationOf(hub, DOC);
  const seek = await playheadAt(hub, 'p0', flicks(AT_S));
  await stopHub(hub);
  const report = await appShowing(ctx, app(), {
    hub, window: WINDOW, runMs: RUN_MS, revisions: [shown], replies: [{ atMs: SEEK_AT_MS, reply: seek }], captureMs: CAPTURE_MS,
  });
  const last = capturedFrames(report).at(-1);
  if (last?.capture == null) throw Error(`${name}: the app captured no frame of its window`);
  const windowFile = join(WORK, `${name}-window.png`);
  copyFileSync(last.capture, windowFile);
  const notices = Array.isArray(reply['notices']) ? reply['notices'] : [];
  return {
    name, file, outcome: reply['outcome'] ?? null, notices, scale: report.scale, size, window: windowFile, renderBack: backFile,
    capturedAtMs: last.atMs, slots: last.slots.map((s) => ({ layer: s.layer, t: s.t })),
  };
}

it('records the app window showing the storybook castle at 6 s, and the castle without its sparkle trail', async (ctx) => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const twin = castleWithoutItsTrail();
  await underTheGpuLease(ctx, async () => {
    const scale = await screenScale(ctx, app());
    const castle = await windowAtSixSeconds(ctx, 'castle', CASTLE, scale);
    const noTrail = await windowAtSixSeconds(ctx, 'castle-no-trail', twin, scale);
    const a = picture(String(castle['window']), 'the castle in the window').image;
    const b = picture(String(noTrail['window']), 'the castle without its trail in the window').image;
    let differ = 0;
    if (a.width === b.width && a.height === b.height) {
      for (let i = 0; i < a.rgba.length; i += 4) if (a.rgba[i] !== b.rgba[i] || a.rgba[i + 1] !== b.rgba[i + 1] || a.rgba[i + 2] !== b.rgba[i + 2]) differ++;
    }
    const record = { atSeconds: AT_S, window: WINDOW, scale, castle, noTrail, differingPixels: differ, howTheyDiffer: howTheyDiffer(a, b) };
    writeFileSync(join(WORK, 'record.json'), `${JSON.stringify(record, null, 1)}\n`);
    console.log(`RECORD #6113 window castle vs castle without its trail at ${AT_S} s: ${differ} px differ (${record.howTheyDiffer})`);
  });
}, 3_600_000);
