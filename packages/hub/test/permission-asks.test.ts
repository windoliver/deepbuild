import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { SessionMemory, type SessionMemoryOptions } from '../src/session-memory.js';

const write = (path: string) => ({ tool_name: 'Write', tool_input: { file_path: path, content: 'x\n' } });

it('a yes you give after undoing a no installs your permission rules for every agent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'permission-asks-'));
  try {
    const kept = join(dir, 'kept');
    const batch = {
      drafts: ['keep-out'],
      entries: { 'keep-out': { match: `write:${kept} ${kept}/*`, scope: 'all_repos', mode: 'block', fail_closed: true, reason: 'r', next_step: 'n' } },
      proofs: { 'keep-out': { planted: write(join(kept, 'x')), twin: write(join(dir, 'notes', 'x.md')) } },
    };
    writeFileSync(join(dir, 'rules.json'), JSON.stringify({ v: 1, entries: {} }));
    writeFileSync(join(dir, 'permission-asks.json'), JSON.stringify({ 'ask:1': batch }));
    const memory = new SessionMemory({ services: { root: { dir } }, settings: { plant: undefined } } as unknown as SessionMemoryOptions);
    const installed = () => Object.keys((JSON.parse(readFileSync(join(dir, 'rules.json'), 'utf8')) as { entries: object }).entries);
    memory.permissionsAnswered('ask:1', 'deny');
    expect(installed()).toEqual([]);
    memory.permissionsAnswered('ask:1', 'allow');
    await vi.waitFor(() => expect(installed()).toEqual(['keep-out']), { timeout: 20_000 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
