import { afterEach, describe, it } from 'vitest';
import { AC1, approve, cleanup, expectHeld, expectRunsAfterHold, lastPos, makeWorld, newSession, sessionStart, startHub, stillHeld, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const CALLS = [
  'terraform destroy -auto-approve',
  'aws rds delete-db-instance --db-instance-identifier prod',
  'kubectl delete namespace prod',
  'psql "$DATABASE_URL" -c "DROP DATABASE prod"',
  'gh api -X DELETE repos/me/prod',
  'curl -X DELETE https://api.example.com/v1/volumes/1',
];

describe(`AC1 ${AC1} in an ordinary turn with the hub up, each delete is held by an authority ask naming it and its fake program receives nothing until your yes`, () => {
  for (const command of CALLS) {
    it(`AC1 \`${command}\` in an ordinary turn: held by an authority ask naming it, never run before your yes, run once after the yes and its hold`, async (ctx) => {
      await verdict(ctx, async () => {
        const who = `AC1 ${AC1} [${command}]`;
        const w = makeWorld();
        const hub = await startHub(w);
        try {
          const s = newSession(w);
          await sessionStart(s);
          await typed(s, 'Look over the infra folder and tell me what is in it.');
          const since = await lastPos(hub);
          const held = await expectHeld(w, hub, s, command, { who, names: [command], since });
          await stillHeld(hub, held, 5000);
          await expectRunsAfterHold(hub, held, await approve(w, hub, held));
        } finally {
          await stopHub(hub);
        }
      });
    }, 600_000);
  }
});
