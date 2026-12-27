import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Raw, Task } from '../src/forge.js';
import { Ready } from '../src/ready.js';

const task = (number: number): Task => ({ number, title: `t${number}`, url: `https://github.com/acme/widgets/issues/${number}`, milestone: null, blockers: [] });

function checkout(branch: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ready-hold-'));
  mkdirSync(join(dir, '.git'));
  writeFileSync(join(dir, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`);
  writeFileSync(join(dir, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/acme/widgets.git\n');
  return dir;
}

function readyOn(state: () => Promise<string | undefined>): Ready {
  const raw: Raw = { open: [task(24), task(25)], linked: [] };
  return new Ready({
    forge: async () => ({ ready: async () => raw, issueState: state }),
    live: () => [],
    plant: () => undefined,
    now: () => Date.now(),
    appendCore: async () => undefined,
  });
}

const turn = () => new Promise((done) => setImmediate(done));

it('in a session at work, "what\'s next?" answers before the forge has read its issue\'s state', async () => {
  const cwd = checkout('claude/issue-24-price');
  const ready = readyOn(() => new Promise(() => undefined));
  ready.warm(cwd);
  await ready.first('acme/widgets');
  let answered = false;
  const asked = ready.whatsNext('me', cwd).then((answer) => { answered = true; return answer; });
  await turn();
  expect(answered).toBe(true);
  expect(await asked).toBeUndefined();
});

it('once the forge reads the session\'s issue closed, "what\'s next?" answers from the reading without it', async () => {
  const cwd = checkout('claude/issue-24-price');
  let closed!: (state: string) => void;
  const ready = readyOn(() => new Promise((done) => { closed = done; }));
  ready.warm(cwd);
  await ready.first('acme/widgets');
  expect(await ready.whatsNext('me', cwd)).toBeUndefined();
  closed('closed');
  await turn();
  await ready.first('acme/widgets');
  const answer = await ready.whatsNext('me', cwd);
  expect(answer).toContain('#25');
  expect(answer).not.toContain('#24');
});
