import assert from 'node:assert/strict';
import test from 'node:test';
import { playScript } from '../3262/script.mjs';
import { AC3, endsWithNothingRecorded } from './judge.mjs';
import { compareWithRecord, showBinary } from './side.mjs';

const SESSIONS = 16;

test('AC3 #3262.693f8038 on #3222\'s 16-session script, where each session ends after its last call, every reply of the canvas side equals the reply of a fresh hub that agrees with the record', { timeout: 30 * 60_000 }, async (t) => {
  showBinary();
  let played;
  const run = await compareWithRecord(`#3222's ${SESSIONS}-session script`, async ({ send }) => { played = await playScript(SESSIONS, send); });
  const { sent, ended } = played;
  const kinds = ['revision', 'patch', 'check', 'render_back_2d', 'render_back_3d'];
  if (kinds.some((k) => !sent[k]) || ended !== SESSIONS) throw Error(`BLOCKED: the script wasn't played whole: it sent ${JSON.stringify(sent)} and ended ${ended} sessions`);
  if (!run.outcomes.presented || !run.outcomes.applied) throw Error(`BLOCKED: no revision of the script was presented or no patch applied (outcomes ${JSON.stringify(run.outcomes)})`);
  if (run.restarts.length !== SESSIONS) throw Error(`BLOCKED: ${run.restarts.length} world changes ended a session, not ${SESSIONS}`);
  const empty = endsWithNothingRecorded(run.restarts);
  if (empty.length) throw Error(`BLOCKED: at the end of ${empty.map((r) => r.ended.join(', ')).join('; ')} the record held no revision the ended session wrote, so its end tests nothing`);
  t.diagnostic(`${run.calls} calls played (${JSON.stringify(sent)}, and a read after each session's end), ${run.kept} kept; ${run.restarts.length} session ends; ${run.scenarios} fresh hubs; outcomes ${JSON.stringify(run.outcomes)}`);
  assert.ok(run.difference === null, `AC3 ${AC3}: on #3222's ${SESSIONS}-session script, ${run.difference?.text}`);
});
