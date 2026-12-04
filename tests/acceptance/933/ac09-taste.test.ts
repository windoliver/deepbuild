import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DOC, ID, REPO, accessInput, criterion, hubOnce, inconclusive, runAccess, sha256, show, shown, type Obj } from './helpers.ts';
import { HUD_FITS, fixture } from './fixtures.ts';

const CRITERION = 'Shown to you: screenshots of the score readout at 100%, 125% and 150% text size, a sound caption and the two team colors, taken by the check run from the canvas\'s own frames, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it';
const AC = criterion(9, CRITERION);
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '933');
const TASTE = join(HERE, 'TASTE.json');
const PICTURES = 5;
const SIDES = [{ name: 'orange_team', role: 'team_a' }, { name: 'blue_team', role: 'team_b' }];
const hub = hubOnce();

describe(`${AC} the pictures of the HUD sizes, a caption and the team colors, and the one taste call on them`, () => {
  it(`${AC} the access.game run takes its pictures from the canvas's own frames and the call recorded on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const others = readdirSync(HERE).filter((f) => f.endsWith('.test.ts') && f !== basename(fileURLToPath(import.meta.url)));
    const readers = others.filter((f) => { const s = readFileSync(join(HERE, f), 'utf8'); return s.includes('TASTE.json') || s.includes('.png'); });
    expect(readers, 'no other test file of this suite reads a picture or the taste call').toEqual([]);

    const h = await hub();
    const f = fixture(DOC.hud, { hud: HUD_FITS, sounds: true, look: { team_a: '#e69f00', team_b: '#0072b2' } });
    const r = await runAccess(h, accessInput(f.at, { hud: ['score'], meaningful: ['alarm', 'steps_behind'], sides: SIDES, frames: { every: 1 } }));
    expect(r.outcome, `the access.game run the pictures come from passes: ${shown(r)}`).toBe('passed');
    const files = new Map(h.pool.files().filter((p) => p.endsWith('.png')).map((p) => [basename(p, '.png'), p]));
    const taken = [...new Set(r.evidence.filter((e) => files.has(e)))];
    expect(taken.length, `the run's evidence names at least ${PICTURES} frames the replicas wrote (three text sizes, a caption, the teams): ${show(r.evidence, 600)}`).toBeGreaterThanOrEqual(PICTURES);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Obj = {};
    taken.forEach((sha, k) => {
      const name = `frame-${String(k).padStart(2, '0')}-${sha.slice(0, 8)}.png`;
      copyFileSync(files.get(sha)!, join(SHOTS, name));
      expect(sha256(readFileSync(join(SHOTS, name))), `${name} holds the frame its name hashes`).toBe(sha);
      hashes[name] = sha;
    });
    const listed = Object.entries(hashes).map(([n, s]) => `  target/acceptance/933/${n}  ${String(s)}`).join('\n');
    console.log(`${ID[9]}: pictures the access.game run took from the canvas's own frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/933/TASTE.json (README: The taste call)`);
    let call: Obj;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as Obj; } catch (err) { return expect.fail(`TASTE.json is not JSON: ${(err as Error).message}`); }
    expect(call['issue'], 'TASTE.json: issue').toBe(933);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID[9]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(call['when']), `TASTE.json: when, an ISO 8601 time, got ${show(call['when'])}`).toBe(true);
    const maker = call['maker'];
    expect(maker && typeof maker === 'object' && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${show(maker)}`).toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Obj;
    const other = Object.keys(hashes).filter((n) => recorded[n] !== hashes[n]);
    if (other.length || Object.keys(recorded).length !== Object.keys(hashes).length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures than this run's: ${other.join(', ') || show(Object.keys(recorded))}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, 1_800_000);
});
