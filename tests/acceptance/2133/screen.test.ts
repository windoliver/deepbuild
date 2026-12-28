import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, type JsonValue, scratch, useShow } from './helpers.ts';

const show = useShow();

function screenLine(scale: JsonValue): { reply: Record<string, unknown>; out: string } {
  const out = join(scratch('screen'), 'window.png');
  const line = { evidence: scratch('evidence'), window: [320, 200], panels: {}, docs: {}, calls: [], out, scale };
  const run = spawnSync(show(), ['screen'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', timeout: 300_000, killSignal: 'SIGKILL', env: { ...process.env, HOME: scratch('home') } });
  expect(run.status, `deep-show screen exits 0: ${run.stderr}`).toBe(0);
  return { reply: JSON.parse(run.stdout.trim().split('\n')[0]!) as Record<string, unknown>, out };
}

describe('#2133 a screen line whose scale is not a number is answered bad_input', () => {
  it('"scale": "2" is answered {"ok":false,"code":"bad_input"} and no PNG is written', () => {
    const { reply, out } = screenLine('2');
    expect(reply).toEqual({ ok: false, code: 'bad_input' });
    expect(existsSync(out), 'no PNG at out').toBe(false);
  });

  it('planted twin: "scale": 2 as a number is not answered bad_input', () => {
    const { reply, out } = screenLine(2);
    expect(reply['code'], JSON.stringify(reply)).not.toBe('bad_input');
    if (process.platform === 'darwin') expect([reply['ok'], existsSync(out)]).toEqual([true, true]);
    else expect(reply).toEqual({ ok: false, code: 'unsupported_platform' });
  });
});
