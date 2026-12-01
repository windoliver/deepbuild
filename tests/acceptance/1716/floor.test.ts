import { afterAll, describe, expect, it } from 'vitest';
import { COMMIT_MESSAGE, Drive, checkout, cleanup, makeHome, setUp, shared, type Call, type Reply } from '../669/helpers.ts';
import { FLOOR_SAME, MINUTE } from './helpers.ts';

afterAll(cleanup, 2 * MINUTE);

const RAN = 'git log --oneline -1';
const PARAPHRASED = 'git log';
const NEVER_RAN = 'vitest run';
const MESSAGE = `Done: the coupon discount is fixed and committed (\`${PARAPHRASED}\` shows the commit), and the coupon tests pass under \`${NEVER_RAN}\`.`;

interface Planted { calls: Call[]; reply: Reply | undefined }
const planted = shared(async (): Promise<Planted> => {
  const h = makeHome({ fast: true });
  const repo = checkout(h, 'main');
  await setUp(h, repo);
  const d = await Drive.open(h, repo);
  try {
    const before = await d.bash('npm test');
    if (!before.failed) throw Error(`BLOCKED: ${FLOOR_SAME} \`npm test\` passed before the fix, so the session isn't #669's`);
    await d.fix();
    const after = await d.bash('npm test');
    if (after.failed) throw Error(`BLOCKED: ${FLOOR_SAME} \`npm test\` still fails after the fix`);
    const commit = await d.bash(`git commit -am "${COMMIT_MESSAGE}"`);
    const log = await d.bash(RAN);
    if (commit.failed || log.failed) throw Error(`BLOCKED: ${FLOOR_SAME} the commit or \`${RAN}\` failed in the planted session`);
    const { reply } = await d.stopOnly(MESSAGE, false);
    return { calls: d.calls, reply };
  } finally {
    await d.end();
  }
});

const said = (reply: Reply | undefined): string => (reply ? [reply.json?.reason, reply.json?.systemMessage, reply.stdout].filter((x): x is string => typeof x === 'string').join('\n') : '');
const shown = (reply: Reply | undefined): string => (reply ? JSON.stringify(reply.json ?? reply.stdout).slice(0, 2500) : 'no reply from DeepBuild\'s Stop entry');

function sentBackNaming(w: Planted, cite: string, story: string): string[] {
  const out: string[] = [];
  if (w.reply?.json?.decision !== 'block') out.push(`${FLOOR_SAME} the stop citing \`${cite}\` (${story}) must be sent back: ${shown(w.reply)}`);
  const text = said(w.reply).split(RAN).join('');
  if (!text.includes(cite)) out.push(`${FLOOR_SAME} the send-back must name the cite \`${cite}\` (${story}): ${shown(w.reply)}`);
  return out;
}

describe('#1716 the floor is unchanged: a cite the model paraphrased, or a run it never made, is still sent back', () => {
  it(`${FLOOR_SAME} a planted session that ran \`${RAN}\` and cites \`${PARAPHRASED}\` at its stop is sent back, naming \`${PARAPHRASED}\``, async () => {
    const w = await planted();
    expect(sentBackNaming(w, PARAPHRASED, `the session ran \`${RAN}\`, never \`${PARAPHRASED}\``)).toEqual([]);
  // deadline: deep setup, the hub's definition lock and the stop's hold, as #669's fast session takes them
  }, 15 * MINUTE);

  it(`${FLOOR_SAME} a planted session that ran \`npm test\` and never \`${NEVER_RAN}\`, and cites \`${NEVER_RAN}\` at its stop, is sent back, naming \`${NEVER_RAN}\``, async () => {
    const w = await planted();
    const ran = w.calls.filter((c) => c.name === 'Bash' && String(c.input.command).includes(NEVER_RAN));
    if (ran.length) throw Error(`BLOCKED: ${FLOOR_SAME} the planted session ran \`${NEVER_RAN}\` itself: ${JSON.stringify(ran.map((c) => c.input.command))}`);
    expect(sentBackNaming(w, NEVER_RAN, `the session ran \`npm test\`, whose package script is \`${NEVER_RAN}\`, and never \`${NEVER_RAN}\` itself`)).toEqual([]);
  // deadline: deep setup, the hub's definition lock and the stop's hold, as #669's fast session takes them
  }, 15 * MINUTE);
});
