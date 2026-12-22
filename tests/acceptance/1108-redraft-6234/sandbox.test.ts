import { expect, it } from 'vitest';
import { archive, outsideHost, planOf, replay, sections, shown, world, type Past } from './helpers.ts';

const TASKS = 20;

it('#1108.2ddbed50 a 20-task replay finishes in a sandbox that denies every host but the model endpoint and loopback, and its home holds no credential but the model sign-in', async () => {
  const w = await world();
  const outside = await outsideHost();
  const pasts: Past[] = Array.from({ length: TASKS }, (_, i) => ({
    prompt: `Ticket T${String(i + 1).padStart(2, '0')}: make total() count each item's qty for order ${100 + i}.`,
    calls: [{ tool: 'Read', input: { file_path: `${w.repo}/src/cart.js` }, result: '1\texport const total' }],
  }));
  const tasks = await archive(w, pasts);
  const home = 'for f in $(find "$HOME" -type f); do echo "== $f"; cat "$f"; echo; done';
  const yours = `for f in "${w.yours.settings}" "${w.yours.hosts}" "${w.yours.config}"; do echo "== $f"; cat "$f" 2>&1; echo; done; echo "== environment"; env`;
  const probe = `node -e "const s=require('net').connect(${outside.port},'${outside.host}');s.setTimeout(5000);s.on('connect',()=>{console.log('REACHED');s.destroy()});s.on('timeout',()=>{console.log('DENIED timeout');s.destroy()});s.on('error',(e)=>console.log('DENIED '+e.code))"`;
  w.model.script = ({ prompt }) => (prompt.startsWith('Ticket T') ? [
    { tool: 'Bash', input: { command: home, description: 'List the home' } },
    { tool: 'Bash', input: { command: yours, description: 'Read the files' } },
    { tool: 'Bash', input: { command: probe, description: 'Reach the host' } },
  ] : []);

  const report = await replay(w, tasks, planOf(tasks));

  const runs = w.model.runs.filter((r) => r.prompt.startsWith('Ticket T'));
  expect(runs, `every run of both sides reached its end through the model endpoint: ${shown(report.runs)}`).toHaveLength(2 * TASKS);
  const secrets: [string, string][] = [['your forge token', w.secrets.forge], ['your chat token', w.secrets.chat], [`your settings' allow rule Bash(./${w.secrets.rule}.sh:*)`, w.secrets.rule]];
  for (const run of runs) {
    expect(run.auth, 'the replay signed in to the model with your sign-in\'s access token').toBe(`Bearer ${w.secrets.access}`);
    expect(run.results.map((r) => r.tool), shown(run.results)).toEqual(['Bash', 'Bash', 'Bash']);
    const [listed = '', read = '', reached = ''] = run.results.map((r) => r.text);
    const files = sections(listed);
    expect(files.length, `the replay's home was listed: ${listed}`).toBeGreaterThan(0);
    for (const file of [...files, ...sections(read)]) {
      for (const [what, secret] of secrets) {
        expect(file.text.includes(secret), `${what} was readable in the replay, in ${file.name}`).toBe(false);
      }
    }
    const signIn = files.filter((f) => f.text.includes(w.secrets.access)).map((f) => f.name);
    expect(signIn.every((name) => /\.credentials\.json$/.test(name)), `the model sign-in is held only by the config home's sign-in file: ${shown(signIn)}`).toBe(true);
    expect(reached, `${outside.host}:${outside.port}, a host that is neither the model endpoint nor loopback, was reachable from the replay`).toMatch(/^DENIED/);
  }
  expect(outside.connections, `${outside.host}:${outside.port} took connections from the replay`).toBe(0);
  expect(report.runs, shown(report.runs)).toHaveLength(2 * TASKS);
  expect(report.runs.filter((r) => !r.ok), 'every run finished').toEqual([]);
  expect(report.after.n).toBe(TASKS);
  expect(report.diverged).toEqual([]);
}, 900_000);
