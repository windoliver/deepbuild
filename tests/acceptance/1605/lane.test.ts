// The lane makes model calls only when you dispatch it, and never in a hosted workflow: the case runner and its
// command refuse in GitHub Actions on any event, starting no agent and no model; a run you start goes ahead; no
// lane of the local preflight runs the cases, and no workflow does (README: The surface under test, AC5).
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC5, baseWithCases, casesModule, fakeAgent, plainEnv, removeRoots, rewordHarmlessly, ROOT, tellToAskEvery, tempDir } from './helpers.ts';

afterAll(removeRoots);
const EVENTS = ['push', 'pull_request', 'workflow_dispatch', 'schedule'];
const hosted = (home: string, event: string) => ({ ...plainEnv(home), CI: 'true', GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: event, GITHUB_WORKFLOW: 'checks', GITHUB_RUN_ID: '1' });

describe(`AC5 ${AC5} the lane makes model calls only when you dispatch it, never in a hosted workflow`, () => {
  it(`AC5 ${AC5} runToolCases refuses in GitHub Actions on ${EVENTS.join(', ')}, starting no agent; the same run started on your machine runs its cases`, async () => {
    const mod = await casesModule();
    const { s, base } = baseWithCases();
    rewordHarmlessly(s, 'deep_ask');
    s.commit('deep_ask: reword');
    const home = join(tempDir(), 'home');
    mkdirSync(home, { recursive: true });
    for (const event of EVENTS) {
      const fake = fakeAgent();
      const report = await mod.runToolCases({ root: s.dir, base, env: hosted(home, event), agent: fake.agent });
      expect(report.outcome, `in a hosted workflow on ${event} the run is refused (${report.reason})`).toBe('refused');
      expect(fake.worlds.length, `in a hosted workflow on ${event} no agent starts`).toBe(0);
    }
    const fake = fakeAgent();
    const report = await mod.runToolCases({ root: s.dir, base, env: plainEnv(home), agent: fake.agent });
    expect(report.outcome, `a run you start is not refused (${report.reason})`).not.toBe('refused');
    expect(fake.worlds.length, 'a run you start runs the cases naming deep_ask').toBeGreaterThan(0);
  }, 300_000);

  it(`AC5 ${AC5} node scripts/config-eval.mjs cases refuses in a hosted workflow and starts no claude or codex; no local preflight lane and no workflow runs the cases`, async () => {
    const { s, base } = baseWithCases();
    tellToAskEvery(s);
    s.commit('tell agents to ask before every command');
    const dir = tempDir();
    const bin = join(dir, 'bin');
    const marker = join(dir, 'model-started');
    mkdirSync(bin, { recursive: true });
    for (const name of ['claude', 'codex']) {
      writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> '${marker}'\nexit 1\n`);
      chmodSync(join(bin, name), 0o755);
    }
    const home = join(dir, 'home');
    mkdirSync(home, { recursive: true });
    for (const event of EVENTS) {
      const env = { ...hosted(home, event), PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin` };
      const r = spawnSync(process.execPath, [join(ROOT, 'scripts/config-eval.mjs'), 'cases', '--base', base], { cwd: s.dir, env, encoding: 'utf8', timeout: 240_000 });
      const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
      expect(r.status, `config-eval.mjs cases exits non-zero in a hosted workflow on ${event}: ${out}`).not.toBe(0);
      expect(out, `config-eval.mjs cases says it refuses to run in a hosted workflow (${event})`).toMatch(/hosted/i);
      expect(existsSync(marker) ? readFileSync(marker, 'utf8') : '', `in a hosted workflow on ${event} no claude or codex starts`).toBe('');
    }

    const { checks } = (await import(join(ROOT, 'scripts/lanes.mjs'))) as { checks: { name: string; commands?: string[][] }[] };
    for (const lane of checks) {
      for (const command of lane.commands ?? []) {
        const runsCases = command.some((a) => /config-eval\.mjs$/.test(a)) && command.includes('cases');
        expect(runsCases, `the local preflight's ${lane.name} lane runs the cases (${command.join(' ')}); only you dispatch them`).toBe(false);
      }
    }
    const workflows = join(ROOT, '.github', 'workflows');
    for (const file of existsSync(workflows) ? readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f)) : []) {
      expect(/config-eval|runToolCases|tests\/acceptance\/1605/.exec(readFileSync(join(workflows, file), 'utf8'))?.[0], `.github/workflows/${file} runs the cases in a hosted workflow`).toBeUndefined();
    }
  }, 600_000);
});
