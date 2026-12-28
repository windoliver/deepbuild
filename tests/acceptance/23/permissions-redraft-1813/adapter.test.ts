import { test } from 'vitest';
import { CANCEL } from '../permissions/helpers.ts';
import { claudeReply } from './plants.ts';
import { cancelGetsCancel } from './scenarios.ts';

test(`${CANCEL} the Claude Code adapter answers a cancelled ask's prompt with cancel: no decision, never deny`, () => {
  cancelGetsCancel(claudeReply());
});
