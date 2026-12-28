import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';
import { LATE, QUIET_STEPS, STRIKE_STEPS, EVERY_STEP, quiet, strike, strikeRelay, yardDoc } from '../../../tests/acceptance/4039/fixtures.ts';
import { FULL, TIMEOUT, hashAt, machineReading, p95, playMatch, useBuilds, useChildren, useTemp, worldRows } from '../../../tests/acceptance/4039/helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const HERE = dirname(fileURLToPath(import.meta.url));

it('records the match data the 4039 evidence draws', async () => {
  const quietDoc = yardDoc();
  const filtered = await playMatch(builds.show(), temp(), 'filtered', { document: quietDoc, steps: QUIET_STEPS, plays: quiet() });
  const full = await playMatch(builds.show(), temp(), 'ring full', { document: quietDoc, steps: QUIET_STEPS, plays: quiet(), ring: 'full' });
  const strikeDoc = yardDoc({ hash_every: EVERY_STEP });
  const onTime = await playMatch(builds.show(), temp(), 'strike on time', { document: strikeDoc, steps: STRIKE_STEPS, plays: strike() });
  const held = await playMatch(builds.show(), temp(), 'strike held', { document: strikeDoc, steps: STRIKE_STEPS, plays: strike(), relay: strikeRelay });
  const rows = worldRows(filtered[0]!);
  const whole = new Map(worldRows(full[0]!).map((r) => [r.step, r.bytes]));
  const restored = held[0]!.restoredAt.get(LATE) ?? null;
  const steps = held[0]!.hashes.filter((h) => h.step >= LATE).map((h) => h.step);
  writeFileSync(join(HERE, 'data.json'), `${JSON.stringify({
    reading: { p95_ms: p95(rows.filter((r) => r.step >= 300).map((r) => r.saveMs)), ...machineReading() },
    checkpoints: rows.map((r) => ({ step: r.step, bytes: r.bytes, full: whole.get(r.step) ?? null, save_ms: r.saveMs, active: r.activeBodies, changes: r.stateChanges })),
    strike: {
      rollbacks: held[0]!.raw['rollbacks'] ?? null,
      restored,
      pre_impact_hash: hashAt(onTime[0]!, LATE - 1) ?? null,
      after: steps.map((s) => ({ step: s, same: hashAt(held[0]!, s) === hashAt(onTime[0]!, s) })),
    },
  }, null, 1)}\n`);
}, TIMEOUT);
