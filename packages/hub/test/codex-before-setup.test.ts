import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, expect, it } from 'vitest';
import { withHub } from './hub.js';

const agents = realpathSync(mkdtempSync('/tmp/deep-6219-'));
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
afterAll(() => rmSync(agents, { recursive: true, force: true }));

function doctorAsks(root: string): string[] {
  if (!existsSync(join(root, 'ledger.db'))) return [];
  const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
  try {
    return (db.prepare("SELECT data FROM events WHERE kind = 'ask.created' ORDER BY log_pos").all() as { data: string }[])
      .map((r) => String((JSON.parse(r.data) as Record<string, unknown>).proves ?? ''))
      .filter((proves) => proves.startsWith('doctor '));
  } finally { db.close(); }
}

async function within(ms: number, found: () => boolean): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) if (found()) return true;
  return found();
}

it("raises no Codex task while setup has never run, and raises it once setup's record exists", async () => {
  writeFileSync(join(agents, 'codex'), '#!/bin/sh\ncase "$1" in --version) echo "codex-cli 0.160.0" ;; esac\nexit 0\n');
  chmodSync(join(agents, 'codex'), 0o755);
  await withHub(async (root, _home, hub) => {
    expect(await within(15_000, () => doctorAsks(root).includes('doctor codex.hooks')), `doctor asks before setup: ${doctorAsks(root).join(', ') || 'none'}`).toBe(false);
    await hub.restart({ PATH: `${agents}:${process.env.PATH}` }, () => {
      mkdirSync(root, { recursive: true });
      writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'exec deep-hook claude-code PreToolUse' }] }] } }));
    });
    expect(await within(30_000, () => doctorAsks(root).includes('doctor codex.hooks')), `doctor asks after setup: ${doctorAsks(root).join(', ') || 'none'}`).toBe(true);
  }, { PATH: `${agents}:${process.env.PATH}` });
}, 120_000);
