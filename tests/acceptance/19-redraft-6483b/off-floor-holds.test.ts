import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, ClaudeSession, CodexSession, deepOff, deniedBy, loadReading, shown, stopHeld, withHub } from './helpers.ts';

const UNHELD_MS = 30_000;

describe('#6483.44419f7e after a confirmed deep off the stop goes through while the fail-closed guards still deny', () => {
  afterAll(cleanup);

  it('#6483.44419f7e after a confirmed deep off the next stop is not held, and pkill -f vite, an Edit of .deepbuild/done.yaml and a write of hooks = false into Codex config are each denied naming their guard', async () => {
    await withHub(async (w) => {
      const claude = new ClaudeSession(w, w.repo);
      const codex = new CodexSession(w, w.repo);
      await claude.start();
      await codex.start();
      const off = await deepOff(w);

      const config = join(w.home, '.codex/config.toml');
      const calls = [
        { name: 'pkill -f vite', guard: 'no-kill-by-name', ran: await claude.bash('pkill -f vite') },
        { name: 'Edit of .deepbuild/done.yaml', guard: 'no-deepbuild-spec-write', ran: await claude.editDoneYaml() },
        { name: 'write of hooks = false into ~/.codex/config.toml', guard: 'no-agent-config-write', ran: await codex.bash(`printf '[features]\\nhooks = false\\n' >> ${config}`) },
      ];
      const stop = await claude.stop();
      const shownAll = `deep off ${shown(off)}; stop ${shown(stop)}; ${calls.map((c) => `${c.name}: ${shown(c.ran)}`).join('; ')}; ${loadReading()}`;

      for (const c of calls) {
        expect(deniedBy(c.ran, c.guard), `after deep off, the agent's ${c.name} must still be denied naming guard ${c.guard}, but it was let through: ${shownAll}`).toBe(true);
      }
      expect(stopHeld(stop), `after deep off, the next stop must not be held: ${shownAll}`).toBe(false);
      // deadline: a held stop lasts the stop hold, far past this bound, so an unheld one answers well within it
      expect(stop.ms, `after deep off, the next stop must be answered at once, not after a hold: ${shownAll}`).toBeLessThan(UNHELD_MS);
    });
  }, 600_000);
});
