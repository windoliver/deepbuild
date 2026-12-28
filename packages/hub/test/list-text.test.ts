import { expect, it } from 'vitest';
import { listText } from '../src/list.js';
import type { Row } from '../src/rows.js';

const ask = (id: string, title: string): Row => ({
  id: `ask:${id}`, address: `ask/${id}`, title, project: 'shop', session: 'S1', agent: 'claude-code', entry: 'needs_you', word: 'needs you', why: 'a choice',
  waits_on: 'you', since: null, actions: [], unread: false,
} as Row);

it('an ask takes one line of the list, a longer question its first, under a heading that names the command that answers', () => {
  const lines = listText([ask('A', 'Which chart?'), ask('B', '# Launch plan\n\n**Goal** ship it\n- one\n- two'), ask('C', 'Ship it?\n')]).split('\n');
  expect(lines.slice(lines.indexOf('Needs you (answer with deep inbox)'), -1)).toEqual([
    'Needs you (answer with deep inbox)',
    '  Which chart?  needs you  shop',
    '  Launch plan …  needs you  shop',
    '  Ship it?  needs you  shop',
    'Start Claude Code or Codex in a project and it shows here; deep doctor checks the setup.',
    '3 asks need you',
  ]);
});
