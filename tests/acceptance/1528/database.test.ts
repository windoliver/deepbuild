import { describe, expect, it } from 'vitest';
import { criterion, judge, runExposure, shown, startApp, startPostgres, staticSpec, type Postgres } from './helpers.ts';

const AC2 = 'A fixture table with row rules on but always true fails, naming the table. A check that only asks whether rules are on passes it and fails this test';

const plantTable = (pg: Postgres, database: string, rule: string): void => {
  pg.sql('postgres', `CREATE DATABASE ${database}`);
  pg.sql(database, [
    "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF; END $$;",
    'CREATE TABLE reading_logs (id integer PRIMARY KEY, owner text NOT NULL, book text NOT NULL);',
    "INSERT INTO reading_logs VALUES (1, 'ana', 'Middlemarch'), (2, 'ben', 'Kindred');",
    'GRANT SELECT ON reading_logs TO anon;',
    'ALTER TABLE reading_logs ENABLE ROW LEVEL SECURITY;',
    `CREATE POLICY members_read ON reading_logs FOR SELECT TO anon USING (${rule});`,
  ].join('\n'));
};

describe('no table the public role reaches has a row rule that is always true', () => {
  it(criterion(AC2), async () => {
    const pg = await startPostgres();
    plantTable(pg, 'always_true', 'true');
    plantTable(pg, 'owner_only', "owner = current_setting('app.user', true)");
    expect(pg.sql('always_true', "SELECT relrowsecurity FROM pg_class WHERE relname = 'reading_logs'").trim(), 'row rules are on for the planted table').toBe('t');

    const site = await startApp('static');
    const spec = { ...staticSpec(site), postgres: { url: pg.url('always_true'), role: 'anon' } };
    const r = await runExposure(spec);
    expect(r.outcome, shown(r)).toBe('failed');
    expect(r.steps.find((s) => s.step === 'database')?.outcome, shown(r)).toBe('failed');
    expect(r.failures.some((f) => f.assertion && f.message.includes('reading_logs')), shown(r)).toBe(true);
    expect(judge(r, spec).outcome).toBe('FAIL');

    const fixedSpec = { ...staticSpec(site), postgres: { url: pg.url('owner_only'), role: 'anon' } };
    const ok = await runExposure(fixedSpec);
    expect(ok.outcome, shown(ok)).toBe('passed');
    expect(ok.steps.find((s) => s.step === 'database')?.outcome, shown(ok)).toBe('passed');
    expect(judge(ok, fixedSpec).outcome).toBe('PASS');
  }, 120_000);
});
