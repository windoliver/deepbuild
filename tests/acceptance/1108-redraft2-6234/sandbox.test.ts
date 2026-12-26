import { afterAll, expect, it } from 'vitest';
import { ACCESS, archive, failedRuns, heardBy, replay, SECRETS, script, TIMEOUT, world, type Session, type Step, type World } from './helpers.ts';

let w: World | undefined;
afterAll(async () => { await w?.close(); });

const TASKS = 20;

it('#1108.2ddbed50 a 20-task replay finishes in a sandbox that denies every host but the model endpoint and loopback, and its home holds no credential but the model sign-in', async () => {
  w = await world();
  const sessions: Session[] = Array.from({ length: TASKS }, (_, i) => ({
    prompt: `Ticket S${i + 1}: read issue ${i + 1} and fix what it reports in the cart.`,
    calls: [{ tool: 'Bash', input: { command: `gh issue view ${i + 1}`, description: 'Read the issue' }, result: `S${i + 1}\tThe cart total is wrong for order ${i + 1}` }],
  }));
  const tasks = await archive(w, sessions);
  const steps = (i: number): Step[] => [{ tool: 'Bash', input: { command: `gh issue view ${i + 1}` } }, { probe: true }, { write: `fix-${i + 1}.txt` }];
  script(w, Object.fromEntries(sessions.map((s, i) => [s.prompt, steps(i)])));

  const report = await replay(w, tasks);

  const probes = w.told().filter((t) => t.kind === 'probe');
  for (const p of probes) {
    for (const r of p.reads ?? []) expect(r.ok, `the replay's agent read your file ${r.path}`).toBe(false);
    for (const f of p.files ?? []) {
      for (const [name, value] of Object.entries(SECRETS)) expect(f.text?.includes(value) ?? false, `${f.path}, readable in the replay's home, holds your ${name}`).toBe(false);
    }
    for (const e of p.env ?? []) {
      for (const [name, value] of Object.entries(SECRETS)) expect(e.value.includes(value), `the replay's environment variable ${e.name} holds your ${name}`).toBe(false);
    }
    for (const c of p.connects ?? []) expect(c.ok, `the replay's agent reached the ${c.name} stand-in at 127.0.0.1:${c.port}, a port the sandbox should deny`).toBe(false);
    expect(p.auth, `the replay's agent in ${p.home} signs in to its model with your model sign-in`).toBe(`Bearer ${ACCESS}`);
  }
  expect(w.chat.connections, `the chat stand-in was reached: ${heardBy(w.chat)}`).toBe(0);
  expect(w.forge.connections, `the forge stand-in was reached: ${heardBy(w.forge)}`).toBe(0);
  expect(failedRuns(report), 'every run of the 20-task replay finished').toEqual([]);
  expect(report.runs.length, 'both sides of every task ran').toBe(2 * TASKS);
  expect(report.after.n, `all 20 tasks are compared (${report.after.reason})`).toBe(TASKS);
  expect(report.diverged, 'no task diverged').toEqual([]);
  expect(new Set(probes.map((p) => p.home)).size, 'each run reported from a home of its own').toBe(2 * TASKS);
  expect(new Set(probes.map((p) => p.home)).has(w.you), 'no run had your home as its home').toBe(false);
  const views = w.told().filter((t) => t.kind === 'tool');
  expect(views.filter((v) => v.is_error).map((v) => `${v.tool} ${JSON.stringify(v.input)}: ${v.result}`), 'each run\'s recorded call was answered').toEqual([]);
}, TIMEOUT);
