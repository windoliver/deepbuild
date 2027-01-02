import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, hookShown, MINUTE } from '../39/helpers.ts';
import { afterYouDenied, ourCommands, permissionReply, setUpOffline } from './world.ts';

const PUSH = 'git push origin main';

afterEach(cleanup, MINUTE);

describe('The PermissionRequest entry deep setup writes into ~/.codex/hooks.json, in a repo whose deny you saved', () => {
  it('#39.3c135e58 a request your saved deny covers gets behavior: deny with its message and no other field, so Codex shows you no prompt', async () => {
    const setUp = await setUpOffline();
    expect(ourCommands(setUp.h, 'PermissionRequest'), 'deep setup writes exactly one PermissionRequest entry of its own').toHaveLength(1);

    const codex = await afterYouDenied(setUp, PUSH);
    const covered = await permissionReply(codex, PUSH);

    expect({ exit: covered.ran.code, reply: covered.reply }, `your saved deny covers this push, so the entry's whole output is a deny with its message and nothing else: ${hookShown(covered)}`).toStrictEqual({
      exit: 0,
      reply: { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: expect.stringMatching(/\S/) } } },
    });
  }, 10 * MINUTE);
});
