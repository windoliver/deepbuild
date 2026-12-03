import { expect, it } from 'vitest';
import { child, committed, hubStart, intact, levelOf, piece, reopen, tempDir } from './helpers.ts';

const AC = '#4475.6dd135fc';
const X = 'acme/xray';
const Y = 'acme/yank';
const R = 'acme/relay';
const OLD = [`${X}@1.0.0`, `${Y}@1.0.0`];
const NEW = [`${R}@1.0.0`];

function packages(): string[] {
  return [piece({ id: X, provides: [levelOf(X)] }), piece({ id: Y, provides: [levelOf(Y)] }), piece({ id: R, provides: [levelOf(R)], replaces: [X, Y] })];
}
async function stateAfter(dir: string): Promise<{ ids: string[]; broken: string[]; started: string }> {
  const w = await reopen(dir);
  const started = await hubStart(w.host);
  const entries = committed(w.home);
  const installed = (await w.host.installed()).map((p) => `${p.id}@${p.version}`).sort();
  expect(installed, 'the host reopened on the home reads what installed.json holds').toEqual(entries.map((e) => `${e.id}@${e.version}`).sort());
  const ids = installed;
  const broken = entries.filter((e) => !intact(e)).map((e) => `${e.id}@${e.version} at ${e.folder}`);
  await w.close();
  return { ids, broken, started: JSON.stringify(started) };
}

it(`${AC} a hub killed at each write of installing ${R}, which replaces ${X} and ${Y}, starts again with all of the old packages or the complete new state, never half-replaced`, async () => {
  const [x, y, r] = packages();
  const whole = tempDir('replace-whole');
  const run = child(['replace', whole, '0', x!, y!, r!]);
  const done = await run.line('DONE', 180_000);
  await run.exit;
  const writes = Number(done.split(' ')[1]);
  expect(done, 'with no kill, the replacement installs, passes conformance and loads').toMatch(/^DONE \d+ checked loaded$/);
  expect((await stateAfter(whole)).ids, 'with no kill, only the new state remains').toEqual(NEW);
  expect(writes, 'the install writes under the home\'s extensions folder').toBeGreaterThan(0);
  const seen: string[] = [];
  for (let at = 1; at <= writes; at++) {
    const dir = tempDir(`replace-${at}`);
    const killed = child(['replace', dir, String(at), x!, y!, r!]);
    await killed.line('SEEDED', 120_000);
    const exit = await killed.exit;
    expect(exit.signal, `the hub is killed at write ${at} of ${writes}: ${killed.lines.join(' | ')}`).toBe('SIGKILL');
    const after = await stateAfter(dir);
    seen.push(`write ${at}: ${after.ids.join(', ')}`);
    expect([OLD, NEW], `killed at write ${at} of ${writes}, the hub starts again with ${after.ids.join(', ') || 'nothing'} installed (each kill point so far: ${seen.join('; ')})`).toContainEqual(after.ids);
    expect(after.broken, `killed at write ${at} of ${writes}, every package installed.json names has its folder intact`).toEqual([]);
  }
}, 900_000);
