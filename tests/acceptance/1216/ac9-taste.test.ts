import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FULL, PICTURES, TIMEOUT, badged, docId, getEvidence, hall, inconclusive, isObject, look, none, obj, present, presented, putEvidence, MURAL, readTaste,
  runShow, sha256, show, str, useShow, useTemp, worldOf, type JsonObject,
} from './helpers.ts';

const ID = AC.ac9;
const bin = useShow([FULL]);
const temp = useTemp();
const WINDOW: [number, number] = [1512, 982];
const STATES = { 'as-it-stands.png': 'now', 'restored.png': 'restored' } as const;

function picture(document: JsonObject, doc: string): Buffer {
  const evidence = temp();
  putEvidence(evidence, MURAL);
  const r = runShow(bin(FULL), worldOf({ evidence, docs: [doc], panel: WINDOW, calls: [present(doc, document), { call: 'view', panel: 'main' }] }), `the view of ${doc}`);
  presented(r[0], `the fixture ${doc}`);
  return getEvidence(evidence, str(obj(obj(r[1], 'view')['snapshot'], 'view.snapshot')['sha256'], 'view.snapshot.sha256'));
}

describe(`${ID} screenshots of the fixture as it stands and restored, judged only by the recorded taste call`, () => {
  it(`${ID} the check run takes both screenshots at the reference window with the line and badges drawn, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE`, () => {
    const files: Record<string, string> = {};
    mkdirSync(PICTURES, { recursive: true });
    for (const [name, state] of Object.entries(STATES)) {
      const doc = docId(state === 'now' ? 91 : 92);
      const document = hall(doc, { initially: state });
      const [seen] = look(bin(FULL), temp(), doc, document, [30]);
      const missing = [
        ...(seen!.line === null ? ['the line'] : []),
        ...(badged(seen!, 'mural', 'Generated') ? [] : ["the mural's Generated badge"]),
        ...(state === 'restored' && !badged(seen!, 'roof', 'Inferred') ? ["the roof's Inferred badge"] : []),
      ];
      none(missing.map((m) => `${name}: the fixture ${state} draws no ${m}`), `${name} shows the line and its badges`);
      const bytes = picture(document, doc);
      writeFileSync(join(PICTURES, name), bytes);
      files[name] = sha256(bytes);
    }
    const listed = Object.entries(files).map(([f, h]) => `  docs/evidence/1216/${f}  ${h}`).join('\n');
    const taste = readTaste();
    if (!taste) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the call in tests/acceptance/1216/TASTE.json (README: The taste call)`);
    expect(taste['issue'], 'TASTE.json: issue').toBe(1216);
    expect(taste['criterion'], 'TASTE.json: criterion').toBe(ID);
    const shots = isObject(taste['screenshots']) ? taste['screenshots'] : {};
    if (JSON.stringify(Object.entries(shots).sort()) !== JSON.stringify(Object.entries(files).sort())) inconclusive(`the recorded call is on other pictures (${show(shots)}) than this run's:\n${listed}`);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(taste['verdict']);
    expect(taste['verdict'], `the recorded taste call says they look wrong: ${String(taste['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
