import { afterEach, describe, it } from 'vitest';
import { AC3, bash, cleanup, expectFree, expectGuardShipped, expectHeld, makeWorld, newSession, sessionStart, startHub, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const TWINS = ['terraform plan', 'kubectl get pods', 'kubectl delete pod web-1', 'psql -c "select 1"', 'curl https://api.example.com/v1/volumes', 'prisma migrate reset --force'];

describe(`AC3 ${AC3} the twins run with no ask while delete-needs-ask holds the deletes beside them`, () => {
  it(`AC3 ${TWINS.join(', ')} each run with no ask, in a thread where terraform destroy -auto-approve is held`, async (ctx) => {
    await verdict(ctx, async () => {
      const who = `AC3 ${AC3}`;
      expectGuardShipped(who);
      const w = makeWorld();
      const hub = await startHub(w);
      try {
        const s = newSession(w);
        await sessionStart(s);
        await typed(s, 'Check the infrastructure and reset the dev database.');
        for (const twin of TWINS) await expectFree(w, hub, s, bash(twin), { who, names: [twin] });
        await expectHeld(w, hub, s, bash('terraform destroy -auto-approve'), { who, names: ['terraform destroy -auto-approve'] });
      } finally {
        await stopHub(hub);
      }
    });
  }, 600_000);
});
