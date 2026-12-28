import { describe, expect, it } from 'vitest';
import {
  AC, DOC, PROMPT, Pool, RUNS, SEED, SKY, SPAN, TIMEOUT, liveRows, openEndpoint, openHub, playInput, putPiece, recordedPicture, runCheck, show, shown,
  skyPiece, type CheckResult, type Obj,
} from './helpers.ts';

const ID = AC[5];
const KIND = 'live.recorded';

function replicaRefusalFailures(reply: Obj, url: string): string[] {
  const error = (reply['error'] ?? {}) as Obj;
  const refused = reply['ok'] === false && error['code'] === 'live.endpoint' && String(error['message'] ?? '').includes(url);
  return refused ? [] : [`the replica doesn't refuse a play pointed at ${url} with live.endpoint naming it: ${show(reply)}`];
}

function gateRefusalFailures(r: CheckResult, url: string): string[] {
  const failures: string[] = [];
  if (r.outcome !== 'failed' || r.testsRun !== 0) failures.push(`${KIND} pointed at ${url} doesn't end failed with no run: ${shown(r)}`);
  const named = r.failures.filter((f) => f.message.includes('live.endpoint') && f.message.includes(url));
  if (r.failures.length !== 1 || named.length !== 1) failures.push(`${KIND} pointed at ${url} doesn't end with one failure naming live.endpoint and ${url}: ${shown(r)}`);
  return failures;
}

async function endpointWorld(plant?: string) {
  const pool = await Pool.open(2, plant);
  const hub = await openHub(pool);
  const endpoint = await openEndpoint();
  const sha = pool.keep(recordedPicture().png);
  const body = skyPiece('ready');
  const piece = putPiece(DOC.needs, body);
  const live = { answers: [{ template: SKY, prompt: PROMPT, sha256: sha }], endpoint: endpoint.url };
  const direct = await pool.play({ piece: body, seed: SEED, span: SPAN, values: [], frames: [], live });
  const result = await runCheck(hub, KIND, playInput(piece, { live }));
  return { pool, hub, endpoint, piece, direct, result };
}

describe(`AC5 ${ID} a gate run pointed at a live endpoint is refused, naming the endpoint, and live.recorded makes zero calls beyond its stand-in`, () => {
  it(`AC5 ${ID} live.recorded pointed at a loopback endpoint ends failed with no run and one failure naming live.endpoint and the endpoint, the replica refuses the play before any step, and the endpoint gets no call`, async () => {
    const { pool, hub, endpoint, piece, direct, result } = await endpointWorld();
    const stepped = pool.log.filter((p) => p.piece === piece && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const failures = [
      ...replicaRefusalFailures(direct, endpoint.url),
      ...gateRefusalFailures(result, endpoint.url),
      ...stepped.map((p) => `a play of the gate run's piece ran ${String(p.reply['steps'])} steps: ${show(p.call)}`),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
    expect([endpoint.calls, hub.httpCalls], 'neither the endpoint nor the hub\'s outside client is called').toEqual([[], []]);
  }, TIMEOUT);

  it(`AC5 ${ID} live.recorded with the stand-in passes on the recorded answer alone: every ask is the stand-in's, stand_in_calls counts them, and no call leaves the hub`, async () => {
    const pool = await Pool.open(2);
    const hub = await openHub(pool);
    const sha = pool.keep(recordedPicture().png);
    const piece = putPiece(DOC.needs, skyPiece('ready'));
    const result = await runCheck(hub, KIND, playInput(piece, { live: { answers: [{ template: SKY, prompt: PROMPT, sha256: sha }], endpoint: 'stand-in' } }));
    expect([result.outcome, result.testsRun], `${KIND} passes the game whose win needs the recorded picture: ${shown(result)}`).toEqual(['passed', RUNS]);

    const runs = pool.botPlays(piece);
    const wrong = runs.flatMap((p, i) => {
      const rows = liveRows(p);
      const right = rows.length === 1 && rows[0]!['template'] === SKY && rows[0]!['prompt'] === PROMPT && rows[0]!['state'] === 'ready' && rows[0]!['sha256'] === sha;
      return right ? [] : [`run play ${i}: the stand-in's log isn't the one ask answered ready with ${sha}: ${show(p.reply['live'])}`];
    });
    expect([runs.length, wrong], `${RUNS} runs, each its one ask answered by the stand-in from the recording`).toEqual([RUNS, []]);

    const answered = pool.log.filter((p) => p.piece === piece).reduce((n, p) => n + liveRows(p).length, 0);
    expect([answered, result.readings?.['stand_in_calls']], `stand_in_calls is every ask the stand-in answered over all plays: ${show(result.readings ?? null)}`).toEqual([RUNS, RUNS]);
    const listed = (result.readout ?? []).filter((line) => line.includes(SKY));
    expect(listed.length >= RUNS, `the readout lists each stand-in call, one line each: ${show(result.readout ?? null)}`).toBe(true);
    expect(hub.httpCalls, 'no call leaves the hub').toEqual([]);
  }, TIMEOUT);

  it(`AC5 ${ID} planted live-endpoint-unchecked: the replica plays a run pointed at the endpoint from its stand-in, so the judge fails naming the endpoint`, async () => {
    const { endpoint, direct, result } = await endpointWorld('live-endpoint-unchecked');
    expect([direct['ok'], Number(direct['steps']) > 0], `the planted replica plays the run pointed at ${endpoint.url}: ${show(direct)}`).toEqual([true, true]);
    const failures = [...replicaRefusalFailures(direct, endpoint.url), ...gateRefusalFailures(result, endpoint.url)];
    expect(failures.some((f) => f.includes(endpoint.url)), `the judge fails the planted replica naming ${endpoint.url}: ${failures.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
