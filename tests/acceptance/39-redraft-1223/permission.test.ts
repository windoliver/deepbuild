import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, hookShown, MINUTE } from '../39/helpers.ts';
import { codexAfterYouAnswered, permissionReply } from './world.ts';

afterEach(cleanup, MINUTE);

describe('A Codex permission request and your saved decisions', () => {
  it('#39.3c135e58 a request your saved deny covers gets behavior: deny with its message and no other field, and one no decision covers gets no decision', async () => {
    const codex = await codexAfterYouAnswered('git push origin main', 'deny');

    const uncovered = await permissionReply(codex, 'git push origin release');
    expect({ exit: uncovered.ran.code, decision: uncovered.reply?.hookSpecificOutput?.decision ?? uncovered.reply?.decision }, `no decision covers this push, so its reply decides nothing: ${hookShown(uncovered)}`).toEqual({ exit: 0, decision: undefined });

    const covered = await permissionReply(codex, 'git push origin main');
    expect({ exit: covered.ran.code, reply: covered.reply }, `your saved deny covers this push, so its reply is deny with a message and nothing else: ${hookShown(covered)}`).toEqual({
      exit: 0,
      reply: { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: expect.stringMatching(/\S/) } } },
    });
  }, 10 * MINUTE);

  it('#39.3c135e58 a request your saved yes covers gets behavior: allow alone, with no edited input and no rule for later', async () => {
    const codex = await codexAfterYouAnswered('git push origin main', 'allow');

    const covered = await permissionReply(codex, 'git push origin main');
    expect({ exit: covered.ran.code, reply: covered.reply }, `your saved yes covers this push, so its reply is allow and nothing else: ${hookShown(covered)}`).toEqual({
      exit: 0,
      reply: { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } },
    });
  }, 10 * MINUTE);
});
