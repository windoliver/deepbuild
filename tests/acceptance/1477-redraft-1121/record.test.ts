import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runBench, skipOffMac, type Obj } from './helpers.ts';

const ARMS = ['blank', 'kit', 'panel', 'list-10k', 'list-100k'];
const dir = mkdtempSync(join(tmpdir(), 'deep-1477-redraft-1121-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let written = 0;
function measuredRecord(args: string[]): Obj {
  const out = join(dir, `record-${written++}.json`);
  runBench(['measure', '--out', out, ...args]);
  return JSON.parse(readFileSync(out, 'utf8')) as Obj;
}

function armsOf(record: Obj): Obj {
  const arms = record['arms'];
  expect(typeof arms === 'object' && arms !== null && !Array.isArray(arms), 'the record holds its arms by name').toBe(true);
  return arms as Obj;
}

function expectEndsInOneLine(record: Obj): string {
  const decision = record['decision'];
  expect(Object.keys(record).at(-1), 'the record ends in its decision').toBe('decision');
  expect(typeof decision, 'the decision is a line of text').toBe('string');
  expect(decision as string, 'the decision is one line').not.toMatch(/\n/);
  return decision as string;
}

describe('#1477 the measurement record', () => {
  it('#1477.b2b9d158 a full run gives every arm with its fingerprint, the panel table that cannot show 100,000 rows reads missed with its reason and counts as a miss, so the record ends in build', (ctx) => {
    skipOffMac(ctx);
    const record = measuredRecord([]);
    const arms = armsOf(record);
    for (const name of ARMS) {
      const arm = arms[name] as Obj | undefined;
      expect(arm, `the record gives the ${name} arm`).toBeDefined();
      const status = arm!['status'];
      expect(['measured', 'missed', 'INCONCLUSIVE'], `the ${name} arm's status`).toContain(status);
      if (status === 'INCONCLUSIVE') {
        expect(typeof arm!['reason'] === 'string' && (arm!['reason'] as string).length > 0, `the ${name} arm says why it is INCONCLUSIVE`).toBe(true);
        continue;
      }
      const fingerprint = arm!['fingerprint'] as Obj | null | undefined;
      expect(typeof fingerprint === 'object' && fingerprint !== null && typeof fingerprint['model'] === 'string', `the ${name} arm carries the machine's fingerprint: ${JSON.stringify(fingerprint)}`).toBe(true);
    }
    for (const name of ['blank', 'kit']) if ((arms[name] as Obj)['status'] === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: the ${name} arm didn't run: ${(arms[name] as Obj)['reason']}`);
    const panel = arms['panel'] as Obj;
    expect(panel['status'], `the panel's table can't hold 100,000 rows of 8 columns: ${JSON.stringify(panel)}`).toBe('missed');
    expect(typeof panel['reason'] === 'string' && (panel['reason'] as string).length > 0, 'the missed panel arm gives its reason').toBe(true);
    const decision = expectEndsInOneLine(record);
    expect(decision, `a missed table arm is a miss, so the line says build: ${decision}`).toMatch(/^build\b/);
  },
  // deadline: the bench build and six arms of about 10 s each, run one after another
  2_700_000);

  it('#1477.b2b9d158 an arm the run leaves out reads INCONCLUSIVE, and the record never says stop without it', (ctx) => {
    skipOffMac(ctx);
    const record = measuredRecord(['--arms', 'blank,kit']);
    const arms = armsOf(record);
    for (const name of ['panel', 'list-10k', 'list-100k']) {
      const arm = arms[name] as Obj | undefined;
      expect(arm, `the record gives the unrun ${name} arm`).toBeDefined();
      expect(arm!['status'], `the unrun ${name} arm: ${JSON.stringify(arm)}`).toBe('INCONCLUSIVE');
    }
    const decision = expectEndsInOneLine(record);
    expect(decision, `with the panel arm unrun nothing shows the kit is enough: ${decision}`).not.toMatch(/^stop\b/);
  },
  // deadline: the bench build and two arms of about 10 s each
  2_400_000);
});
