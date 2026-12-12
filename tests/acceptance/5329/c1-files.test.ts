import { describe, expect, it } from 'vitest';
import { C1, STDOUT_CAP, TIMEOUT, letters, openHostWith, planted, refusalOf, sha256, toolOfKind, totalBytes } from './helpers.ts';

const KIND = 'bulk.write';
const EACH = 40 * 1024 * 1024;

describe(`${C1} a job tool hands its outputs to the host as files, past the 64 MiB a stdout answer holds`, () => {
  it(`${C1} a tool on this machine writes two 40 MiB outputs as files in the folder the host gives it, runJobTool answers each one's bytes by name, 80 MiB in all, and a host planted host_reads_stdout_only fails the same run`, async () => {
    const h = await openHostWith(['bulk']);
    const tool = toolOfKind(h, KIND);
    const params = h.host.jobParams(KIND, { bytes: EACH });
    const wrote = await h.host.runJobTool(tool, KIND, params, {});
    expect(Object.keys(wrote).sort(), 'the host takes the two files as the outputs a and b').toEqual(['a', 'b']);
    expect(totalBytes(wrote), 'the outputs are past the 64 MiB a stdout answer holds').toBeGreaterThan(STDOUT_CAP);
    expect({ a: wrote['a']!.length, b: wrote['b']!.length }, 'each output is its file\'s 41,943,040 bytes').toEqual({ a: EACH, b: EACH });
    expect({ a: sha256(wrote['a']!), b: sha256(wrote['b']!) }, 'each output is the bytes its file holds').toEqual({ a: sha256(letters(97, EACH)), b: sha256(letters(65, EACH)) });

    const twin = await planted('host_reads_stdout_only', () => refusalOf(() => h.host.runJobTool(tool, KIND, params, {})));
    expect(twin, 'a host that takes outputs only through the one stdout string fails the run').not.toBe('');
  }, TIMEOUT);
});
