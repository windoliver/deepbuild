import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, PLAY, SCENE_SIZE, SEED, STEP, scenePiece, sha256, type JsonObject, type JsonValue } from './fixtures.ts';
import { REPO, Script, TAG, ac, inconclusive, obj, prebuild, presented, runShow, show, useTemp } from './helpers.ts';
import { playtest, said } from './playtest.ts';
import { goEntries, localBots } from './surface.ts';

prebuild('deep-show');
const temp = useTemp();

const EVIDENCE = join('docs', 'evidence', '5878');
const TASTE = join('tests', 'acceptance', '5878', 'TASTE.json');
const RECORDING = 'two-bots-split.mp4';
const PACE = [40, 55] as const;
const STEPS = 360;

type Call = { who: string; when: string; verdict: string; note?: string };
function recordedCall(hash: string): Call {
  if (!existsSync(join(REPO, TASTE))) return inconclusive(`no taste call is recorded: show the owner ${join(EVIDENCE, RECORDING)}, whose frames are ${hash}, and record the answer in ${TASTE} (README: The taste call)`);
  const call = obj(JSON.parse(readFileSync(join(REPO, TASTE), 'utf8')) as JsonValue, 'TASTE.json');
  expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([5878, TAG[8]]);
  expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
  expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
  expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
  const held = (call['recordings'] as JsonObject | undefined)?.[RECORDING];
  if (held !== hash) return inconclusive(`the call of ${String(call['who'])} was made on another recording: its frames ${String(held)}, this run's ${hash}`);
  return call as unknown as Call;
}

describe(`${ac(8)} two bots play the co-op level in split views`, () => {
  it(`${ac(8)} the check run records two bots playing the co-op level in split views, and the recorded taste call on that recording says it looks right; without one the run is INCONCLUSIVE`, async () => {
    const piece = scenePiece(DOC(8));
    const { result, plays } = await playtest(piece, {
      play: PLAY, bots: [localBots(...PACE.map((every) => ({ legal: { pick: 'seeded', every } })))], runs: 1, seed: SEED, span: { steps: STEPS },
      goals: [{ name: 'door', when: 'level.open' }], frames: { every: 0 },
    });
    expect(result.outcome, `the two bots open the door: ${said(result)}`).toBe('passed');
    const track = plays.find((p) => p.entries.length > 0)?.entries ?? [];
    expect([...new Set(goEntries(track).map((e) => e.player))].sort(), 'the recording is of both bots').toEqual([1, 2]);

    const s = new Script(DOC(8));
    const film = join(temp(), RECORDING);
    s.present(piece.doc);
    s.export({ out: film, video: { codec: 'h264' }, frame_rate: [30, 1], range: [0, STEPS * STEP], track });
    const [shown, exported] = runShow(temp(), s, { size: SCENE_SIZE, programs: [piece.program] }, 'the recording');
    presented(shown!, 'the co-op level');
    expect(exported!['outcome'], `the recording is written: ${show(exported)}`).toBe('exported');
    mkdirSync(join(REPO, EVIDENCE), { recursive: true });
    copyFileSync(film, join(REPO, EVIDENCE, RECORDING));
    const frames = obj(exported!['receipt'], 'the export\'s receipt')['frame_hashes'];
    const hash = sha256(JSON.stringify(frames));
    console.log(`${ac(8)}: ${join(EVIDENCE, RECORDING)}, its frames ${hash}`);

    const call = recordedCall(hash);
    expect(call.verdict, `the taste call of ${call.who} at ${call.when}${call.note ? `: ${call.note}` : ''}`).toBe('looks_right');
  });
});
