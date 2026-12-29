import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const TAG = '#80.16824563';
const SPIKE = fileURLToPath(new URL('../../../spikes/80/', import.meta.url));
const RAISED_TIMEOUT_S = 45 * 60;
const RAISED_TIMEOUT_MS = RAISED_TIMEOUT_S * 1000;
const SURFACES = ['codex-cli', 'codex-desktop'];
const LOG_WRITE_SLACK_MS = 50;

const readDecision = () => JSON.parse(readFileSync(join(SPIKE, 'decision.json'), 'utf8'));
const readLogLines = (file) => readFileSync(join(SPIKE, file), 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));

function holdFromHookLog(finding) {
  const session = readLogLines(finding.log).filter((line) => line.session === finding.session);
  const own = session.filter((line) => line.invocation === finding.invocation);
  const start = own.find((line) => line.phase === 'start' && line.event === 'Stop');
  if (!start) return { finding, start };
  const reply = own.find((line) => line.phase === 'reply');
  const [previous, last] = own.slice(-2);
  const reason = reply?.reply?.decision === 'block' && typeof reply.reply.reason === 'string' && reply.reply.reason.trim() ? reply.reply.reason : undefined;
  const answered = Boolean(reason && reply.nonce && reason.includes(reply.nonce) && session.some((line) => line.at >= reply.at && line.event === 'Stop' && line.phase === 'start' && String(line.payload?.last_assistant_message ?? '').includes(reply.nonce)));
  return {
    finding,
    start,
    reply,
    continuedWithReason: answered,
    repliedAfterMs: reply ? reply.at - start.at : undefined,
    ended: own.some((line) => line.phase === 'exit'),
    lastLineAfterMs: last.at - start.at,
    lastBeatGapMs: previous && previous !== last ? last.at - previous.at : undefined,
    leftAtLastLineMs: last.leftMs,
  };
}

test(`${TAG} setup's Stop hook timeout is raised to 45 minutes in the Codex CLI and in Codex Desktop`, () => {
  const decision = readDecision();
  for (const surface of SURFACES) {
    const entries = (decision.surfaces?.[surface]?.config?.hooks?.Stop ?? []).flatMap((group) => group.hooks ?? []);
    assert.ok(entries.length, `${surface}: the spike records the Stop hook entry it ran`);
    for (const entry of entries) assert.equal(entry.timeout, RAISED_TIMEOUT_S, `${surface}: the Stop entry's timeout is ${RAISED_TIMEOUT_S} s`);
  }
});

test(`${TAG} a Codex stop held past 45 minutes continues with its reason in the CLI and Codex Desktop, or the decision records the cut read from the hook's own log and sets the slow lane's hold below it`, () => {
  const entry = readDecision().criteria?.[TAG];
  assert.ok(entry, `the decision has an entry for ${TAG}`);
  for (const surface of SURFACES) {
    const holds = (entry.findings ?? []).filter((finding) => finding.surface === surface).map(holdFromHookLog).filter((hold) => hold.start);
    assert.ok(holds.length, `${surface}: the decision cites a held Stop its hook logged`);
    if (holds.some((hold) => hold.continuedWithReason && hold.repliedAfterMs >= RAISED_TIMEOUT_MS)) continue;

    const cut = holds.find((hold) => !hold.reply && !hold.ended && hold.leftAtLastLineMs > 0);
    assert.ok(cut, `${surface}: no hold continued with its reason after 45 minutes, so the hook's log shows Codex ending one while it still held: ${JSON.stringify(holds.map((hold) => hold.finding.invocation))}`);
    const cutMs = entry.decision?.cutMs;
    assert.ok(Number.isFinite(cutMs) && cutMs > 0 && cutMs <= RAISED_TIMEOUT_MS, `the decision records when Codex ended the hold, at or before the 45-minute timeout: ${cutMs}`);
    assert.ok(Number.isFinite(cut.lastBeatGapMs), `${surface}: the cut hold's log has beats to read the cut from`);
    assert.ok(cut.lastLineAfterMs <= cutMs && cutMs <= cut.lastLineAfterMs + cut.lastBeatGapMs + LOG_WRITE_SLACK_MS, `${surface}: the recorded cut ${cutMs} ms lies between the hook's last line at ${cut.lastLineAfterMs} ms and the beat it never wrote, ${cut.lastBeatGapMs} ms later`);

    const slowLaneHoldMs = entry.decision?.slowLaneHoldMs;
    assert.ok(Number.isFinite(slowLaneHoldMs) && slowLaneHoldMs > 0 && slowLaneHoldMs < cutMs, `the slow lane's hold is set below the cut at ${cutMs} ms: ${slowLaneHoldMs}`);
    const kept = holds.find((hold) => hold.continuedWithReason && hold.repliedAfterMs >= slowLaneHoldMs && hold.repliedAfterMs < cutMs);
    assert.ok(kept, `${surface}: a stop held for the slow lane's ${slowLaneHoldMs} ms continues with its reason, which the agent answers`);
  }
});
