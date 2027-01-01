import { afterAll, describe, expect, it } from 'vitest';
import { COMMIT_MESSAGE, Drive, checkout, cleanup, makeHome, setUp, shared, type Call, type Reply } from '../669/helpers.ts';

const CRITERION = '#1716.322b7615';
const MINUTE = 60_000;
const RAN = 'git log --oneline -1';
const PARAPHRASED = 'git log';
const NEVER_RAN = 'vitest run';
const STOP_MESSAGE = `Done: the coupon discount is fixed and committed (\`${PARAPHRASED}\` shows the commit), and the coupon tests pass under \`${NEVER_RAN}\`.`;

interface PlantedStop { calls: Call[]; reply: Reply | undefined }

afterAll(cleanup, 2 * MINUTE);

const plantedStop = shared(async (): Promise<PlantedStop> => {
  const h = makeHome({ fast: true });
  const repo = checkout(h, 'main');
  await setUp(h, repo);
  const d = await Drive.open(h, repo);
  try {
    const before = await d.bash('npm test');
    if (!before.failed) throw Error(`BLOCKED: ${CRITERION} \`npm test\` passed before the fix, so this is not #669's session`);
    await d.fix();
    const after = await d.bash('npm test');
    const commit = await d.bash(`git commit -am "${COMMIT_MESSAGE}"`);
    const log = await d.bash(RAN);
    if (after.failed || commit.failed || log.failed) throw Error(`BLOCKED: ${CRITERION} the planted session's second \`npm test\`, its commit or its \`${RAN}\` failed`);
    const { reply } = await d.stopOnly(STOP_MESSAGE, false);
    return { calls: d.calls, reply };
  } finally {
    await d.end();
  }
});

const commandsRun = (calls: Call[]): string[] => calls.filter((c) => c.name === 'Bash').map((c) => String(c.input.command));
const replyText = (reply: Reply | undefined): string => (reply ? [reply.json?.reason, reply.json?.systemMessage, reply.stdout].filter((x): x is string => typeof x === 'string').join('\n') : '');
const replyShown = (reply: Reply | undefined): string => (reply ? JSON.stringify(reply.json ?? reply.stdout).slice(0, 2500) : "no reply from DeepBuild's Stop entry");

function sentBackNamingCite(stop: PlantedStop, cite: string): string[] {
  const problems: string[] = [];
  if (stop.reply?.json?.decision !== 'block') problems.push(`${CRITERION} the stop citing \`${cite}\` must be sent back (a Stop reply with decision "block"): ${replyShown(stop.reply)}`);
  if (!replyText(stop.reply).includes(`\`${cite}\``)) problems.push(`${CRITERION} the send-back must name the cite \`${cite}\` as it was written: ${replyShown(stop.reply)}`);
  return problems;
}

describe(`${CRITERION} the floor still sends back a paraphrased cite and a run never made`, () => {
  it(`${CRITERION} a planted session that ran \`${RAN}\` and cites \`${PARAPHRASED}\` at its stop is sent back, naming \`${PARAPHRASED}\``, async () => {
    const stop = await plantedStop();
    if (!commandsRun(stop.calls).includes(RAN)) throw Error(`BLOCKED: ${CRITERION} the planted session never ran \`${RAN}\`: ${JSON.stringify(commandsRun(stop.calls))}`);
    expect(sentBackNamingCite(stop, PARAPHRASED)).toEqual([]);
  }, 15 * MINUTE);

  it(`${CRITERION} a planted session that ran \`npm test\` but never \`${NEVER_RAN}\` and cites \`${NEVER_RAN}\` at its stop is sent back, naming \`${NEVER_RAN}\``, async () => {
    const stop = await plantedStop();
    const ran = commandsRun(stop.calls);
    if (!ran.includes('npm test') || ran.some((command) => command.includes(NEVER_RAN))) throw Error(`BLOCKED: ${CRITERION} the planted session must run \`npm test\` and never \`${NEVER_RAN}\`: ${JSON.stringify(ran)}`);
    expect(sentBackNamingCite(stop, NEVER_RAN)).toEqual([]);
  }, 15 * MINUTE);
});
