import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, LONG, REPO, inconclusive, sha256, type JsonValue } from './helpers.ts';

const SHOWN = join(REPO, 'docs', 'evidence', '230');
const TASTE = join(REPO, 'tests', 'acceptance', '230', 'TASTE.json');
const SCREENSHOTS = [0, 12, 24].flatMap((k) => [`container-frame-${k}.png`, `mac-frame-${k}.png`]);
const RECORDING = ['container-film.mp4'];
const CONTAINER_RUN = 'shown-container.json';
const MAC_RUN = 'shown-mac.json';
const ID = AC[9].split(' ')[1]!;

describe(`${AC[9]} the first frames of the container's delivery beside the reference Mac's, the recording of the exported film, and the one taste call on them`, () => {
  it(`${AC[9]} the recorded call on exactly the check run's six screenshots and its recording, taken in an x86_64 container that isn't emulated, says they look right; without them or the call the run is INCONCLUSIVE, never PASS`, () => {
    const names = [...SCREENSHOTS, ...RECORDING];
    const missing = [...names, CONTAINER_RUN, MAC_RUN].filter((f) => !existsSync(join(SHOWN, f)));
    if (missing.length) inconclusive(`the check run's screenshots and recording are not in docs/evidence/230/: ${missing.join(', ')} (README: The taste call)`);
    const hashes = Object.fromEntries(names.map((f) => [f, sha256(readFileSync(join(SHOWN, f)))]));
    const read = (f: string): { platform?: unknown; emulated?: unknown; files?: Record<string, unknown> } => JSON.parse(readFileSync(join(SHOWN, f), 'utf8')) as { files?: Record<string, unknown> };
    const run = read(CONTAINER_RUN);
    const written = { ...run.files, ...read(MAC_RUN).files };
    const strays = names.filter((f) => written[f] !== hashes[f]);
    if (strays.length) inconclusive(`these files in docs/evidence/230/ aren't the ones the check run wrote, by ${CONTAINER_RUN} and ${MAC_RUN}: ${strays.join(', ')}`);
    const listed = names.map((f) => `  ${join('docs', 'evidence', '230', f)}  ${hashes[f]}`).join('\n');
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/230/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(230);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(ID);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(c['when']) && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const other: string[] = [];
    for (const [key, files] of [['screenshots', SCREENSHOTS], ['recording', RECORDING]] as const) {
      const recorded = c[key];
      expect(typeof recorded === 'object' && recorded !== null && !Array.isArray(recorded), `TASTE.json: ${key}, by name`).toBe(true);
      const byName = recorded as Record<string, JsonValue>;
      expect(Object.keys(byName).sort(), `TASTE.json: ${key} names ${files.join(', ')}`).toEqual([...files].sort());
      other.push(...files.filter((f) => byName[f] !== hashes[f]).map((f) => `${f} recorded ${String(byName[f])}, on disk ${hashes[f]}`));
    }
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other files: ${other.join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    if (run.platform !== 'linux/amd64' || run.emulated !== false) inconclusive(`the call (${String(c['who'])}, ${String(c['when'])}) says they look right, on pictures of the ${String(run.platform)} container${run.emulated === true ? ', emulated' : ''}; the criterion's container is Linux x86_64, so the pictures of an x86_64 Linux host's container decide it`);
    console.log(`${AC[9]}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, LONG);
});
