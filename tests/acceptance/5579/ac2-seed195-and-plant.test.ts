import { describe, expect, it } from 'vitest';
import { AC, MERGE_BASE_GLINT, PLANT_ENV, SEED_195_SHA, SWEEP_TIMEOUT, procedural, runJob, sha256, show, sweep } from './helpers.ts';

const SEED = /^seed (\d+), (?:32|48|64) px, (?:4|8|16|32) frames: /;

describe(`${AC[2]} seed-195 holds and the merge base's glint fails`, () => {
  it(`${AC[2]} seed-195's bytes are unchanged: the fixture expects the sprite of sha256 ${SEED_195_SHA.slice(0, 12)} and sprite.procedural on its params writes it`, async () => {
    const t = await procedural();
    const fixtures = ((t.kind['qualification'] as { fixtures?: Record<string, any>[] } | undefined)?.fixtures ?? []);
    const f = fixtures.find((x) => x['name'] === 'seed-195');
    expect(f ? '' : `sprite.procedural declares no fixture seed-195: ${show(fixtures.map((x) => x['name']))}`).toBe('');
    const want = f!['expect']?.['sprite'];
    const expected = typeof want === 'string' ? Buffer.from(want, 'utf8') : Buffer.from(String(want?.['base64'] ?? ''), 'base64');
    expect(sha256(expected), 'seed-195 expects the merge base\'s sprite bytes').toBe(SEED_195_SHA);
    const ran = await runJob(t, f!['params']);
    expect([ran.broke, ran.refused], `the job runs seed-195's params ${show(f!['params'])}`).toEqual([null, null]);
    expect(sha256(Buffer.from(ran.outputs['sprite'] ?? '', 'base64')), 'the job writes seed-195\'s bytes').toBe(SEED_195_SHA);
  }, SWEEP_TIMEOUT);

  it(`${AC[2]} planted ${MERGE_BASE_GLINT} draws the merge base's glint and fails the first criterion's sweep, naming a seed from 1 to 50 whose loop snaps at the wrap`, async () => {
    const t = await procedural();
    const { failures } = await sweep(t, MERGE_BASE_GLINT);
    const snaps = failures.filter((f) => SEED.test(f) && /sprite\.drift/.test(f) && /\bwrap\b/.test(f));
    expect(snaps.length, `${PLANT_ENV}=${MERGE_BASE_GLINT} fails sprite.frames at the wrap for some seed: ${failures.slice(0, 5).join(' | ') || 'no failure'}`).toBeGreaterThan(0);
    const seed = Number(SEED.exec(snaps[0]!)?.[1]);
    expect(seed >= 1 && seed <= 50, `the failure names a seed from 1 to 50: ${snaps[0]}`).toBe(true);
  }, SWEEP_TIMEOUT);
});
