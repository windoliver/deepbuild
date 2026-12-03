import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, EVIDENCE_77, FILMS, RECORDING, REPO, SHOT, TASTE, film, inconclusive, isObject, sha256, show, type JsonValue } from './helpers.ts';

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const rel = (name: string): string => relative(REPO, join(EVIDENCE_77, name));

describe(`${AC[5]} the check run's screenshot and recording of each of the six films, and the one taste call on them`, () => {
  it(`${AC[5]} one screenshot per film at its own size and one MP4 recording per film are in docs/evidence/77/, and the run reads INCONCLUSIVE unless a recorded taste call on exactly these files says they look right`, () => {
    const missing = FILMS.flatMap((f) => [SHOT(f), RECORDING(f)]).filter((n) => !existsSync(join(EVIDENCE_77, n)));
    if (missing.length) inconclusive(`the check run's files are not in docs/evidence/77/: ${missing.join(', ')} (README: Deliverables: evidence)`);
    const hashes: Record<string, string> = {};
    for (const name of FILMS) {
      const f = film(name);
      const png = readFileSync(join(EVIDENCE_77, SHOT(name)));
      expect(png.subarray(0, 8).equals(PNG), `${rel(SHOT(name))} is a PNG`).toBe(true);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], `${rel(SHOT(name))} is a frame of ${f.label} at its size`).toEqual(f.size);
      hashes[SHOT(name)] = sha256(png);
      const mp4 = readFileSync(join(EVIDENCE_77, RECORDING(name)));
      expect(mp4.length > 12 && mp4.toString('latin1', 4, 8) === 'ftyp', `${rel(RECORDING(name))} is an MP4`).toBe(true);
      hashes[RECORDING(name)] = sha256(mp4);
    }
    const listed = Object.entries(hashes).map(([n, h]) => `  ${rel(n)}  ${h}`).join('\n');
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/77/TASTE.json (README: Deliverables: TASTE.json)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(77);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#77.b55780b5');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])) && /^\d{4}-\d\d-\d\dT/.test(c['when']), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = isObject(c['screenshots']) ? c['screenshots'] : {};
    const other = Object.keys(hashes).filter((n) => shots[n] !== hashes[n]);
    if (other.length || Object.keys(shots).length !== Object.keys(hashes).length) inconclusive(`the recorded call was made on other files (${show(shots)}), not this run's:\n${listed}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
  }, 60_000);
});
