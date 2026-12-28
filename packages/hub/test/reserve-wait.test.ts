// A definition held at your reserve (#322): the session is told once that it waits, however many window reports
// come while the window stays at the reserve, and it locks on the first report that shows the window clear. Real
// record and git repo; the definition locked through the kernel's own path.
import { describe, expect, it } from 'vitest';
import { ASK, askTasks } from './ask-tasks-host.js';

describe('a definition held at your reserve', () => {
  it('is reported once while the window stays at the reserve, and locks once the window clears', async () => {
    let why: string | undefined = 'plan window: acct@example.test\'s five-hour window is 97% used, at your 5% reserve';
    const readings: string[] = [];
    const { repo, record, tasks, session, now } = await askTasks({ ask: ASK, budget: null }, null, { reading: async (_s, _a, text) => { readings.push(text); }, atReserve: () => why });
    const task_ref = `session:${session}#0`;
    await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref, text: ASK, prompt: ASK, at: now() });
    const settle = () => new Promise((r) => setTimeout(r, 50));
    await settle();
    expect(readings, 'one reading: the definition waits at the reserve').toHaveLength(1);
    expect(readings[0]).toContain('held at your reserve');
    // Three window reports while the window stays at the reserve: nothing new to say.
    for (let i = 0; i < 3; i++) { tasks.windowChanged(); await settle(); }
    expect(readings, 'still the one reading').toHaveLength(1);
    expect(await record.raw("SELECT 1 FROM definitions WHERE state = 'locked'")).toHaveLength(0);
    // The window clears: the lock lands.
    why = undefined;
    tasks.windowChanged();
    for (let i = 0; i < 50 && !(await record.raw("SELECT 1 FROM definitions WHERE state = 'locked'")).length; i++) await settle();
    expect(await record.raw("SELECT 1 FROM definitions WHERE state = 'locked'"), 'locked once the window cleared').toHaveLength(1);
    await record.close();
  });
});
