import { describe, expect, it } from 'vitest';
import { docId } from '../4215/core.mjs';
import { lastFrameOfApp, sameDoc, short, useApp, useHanded, type JsonObject } from './app.ts';
import { AC } from './reply.mjs';

const DOCUMENTS = 64;
const RUN_MS = 5_000;
const app = useApp();
const handedFor = useHanded(DOCUMENTS);

function pictureTheCoreGave(presented: JsonObject[], doc: string): { rev: unknown; picture: string | undefined } {
  const own = presented.filter((p) => sameDoc(p['doc'], doc)).at(-1);
  const layers = Array.isArray(own?.['layers']) ? own['layers'] : [];
  const layer = layers.find((l) => typeof l === 'object' && l !== null && !Array.isArray(l) && sameDoc(l['doc'], doc)) as JsonObject | undefined;
  return { rev: own?.['rev'], picture: typeof layer?.['picture'] === 'string' ? layer['picture'] : undefined };
}

describe(`${AC[2]} the app's panel draws every writer layer after a whole revision`, () => {
  it(`${AC[2]} after a whole revision of one of ${DOCUMENTS} documents on the panel, the app's last frame paints each of the ${DOCUMENTS} writer layers with the picture the core gave it in its document's newest presented revision, counted`, (ctx) => {
    if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the app's window draws on macOS only; this is ${process.platform}`);
    const handed = handedFor();
    const expected = Array.from({ length: DOCUMENTS }, (_, i) => ({ doc: docId(i + 1), ...pictureTheCoreGave(handed.presented, docId(i + 1)) }));
    expect(expected[0]!.rev, `the hub hands the app document 1's whole revision, revision ${String(handed.whole['rev'])}`).toBe(handed.whole['rev']);
    const unpictured = expected.filter((e) => e.picture === undefined).map((e) => e.doc);
    if (unpictured.length > 0) throw Error(`BLOCKED: the hub handed the app no picture for the writer layer of ${unpictured.length} documents in their own presented revisions: ${unpictured.slice(0, 4).join(', ')}; handed ${short(handed.presented.at(-1), 1500)}`);
    const frame = lastFrameOfApp(app(), handed, RUN_MS);
    const painted = new Set(frame.pictures);
    const drawn = expected.filter((e) => painted.has(e.picture!));
    const undrawn = expected.filter((e) => !painted.has(e.picture!)).map((e) => `${e.doc}@${String(e.rev)} ${e.picture!.slice(0, 12)}`);
    console.log(`${AC[2]} reading: ${JSON.stringify({ documents: DOCUMENTS, handed: handed.presented.length, frames: frame.frames, painted: frame.pictures.length, drawn_with_their_picture: drawn.length })}`);
    expect(undrawn, `the writer layers the app's last frame doesn't paint with the picture the core gave them (${frame.pictures.length} pictures painted)`).toEqual([]);
    expect(drawn.length, `the writer layers the app's last frame paints with the picture the core gave them`).toBe(DOCUMENTS);
  }, 3_600_000);
});
