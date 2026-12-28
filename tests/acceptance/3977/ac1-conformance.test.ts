import { describe, expect, it } from 'vitest';
import { blocked, type Ran } from '../238/helpers.ts';
import { CRITERIA, TIMEOUT, VENDORED, assertionsOf, resultKey, runOf, runsInChrome, runsOnMac, runsOnX64, wrongnessOf, type Assertion } from './helpers.ts';

const ID = CRITERIA.conformance;

const everyAssertion = (): Assertion[] => VENDORED.flatMap((file) => assertionsOf(file).map((a) => ({ ...a, at: `${file.split('/')[0]}/${a.at}` })));

const failuresOn = (host: string, assertions: Assertion[], runs: Ran[]): string[] =>
  assertions.flatMap((a, i) => { const w = wrongnessOf(a, runs[i]!); return w ? [`${a.at} ${a.export} on ${host}: ${w}`] : []; });

const differences = (assertions: Assertion[], a: Ran[], b: Ran[]): string[] =>
  assertions.flatMap((x, i) => (resultKey(a[i]!) === resultKey(b[i]!) ? [] : [`${x.at} ${x.export}`]));

describe(`${ID} the WebAssembly 2.0 core fixed-width SIMD conformance suites pass through the sandbox rewrite with identical result bytes on arm64, x86_64 and headless Chrome`, () => {
  it('every assertion of the vendored suites passes on arm64 and in headless Chrome, with the same result bytes', async () => {
    if (process.arch !== 'arm64') blocked(`this leg runs on an arm64 Mac; this host is ${process.arch}`);
    const assertions = everyAssertion();
    expect(assertions.length, `${ID}: the vendored suites hold their 3,962 assertions`).toBe(3962);
    const calls = assertions.map(runOf);
    const arm = runsOnMac(calls);
    const web = (await runsInChrome(calls)).runs;
    const failed = [...failuresOn('arm64', assertions, arm), ...failuresOn('headless Chrome', assertions, web)];
    expect(failed.slice(0, 25), `${ID}: ${failed.length} assertions fail`).toEqual([]);
    const differ = differences(assertions, arm, web);
    expect(differ.slice(0, 25), `${ID}: ${differ.length} assertions give other bytes in headless Chrome than on arm64`).toEqual([]);
  }, TIMEOUT);

  it('every assertion of the vendored suites passes on Linux x86_64 with the result bytes of arm64', () => {
    const assertions = everyAssertion();
    const calls = assertions.map(runOf);
    const arm = runsOnMac(calls);
    const x64 = runsOnX64(calls);
    const failed = failuresOn('x86_64', assertions, x64);
    expect(failed.slice(0, 25), `${ID}: ${failed.length} assertions fail on x86_64`).toEqual([]);
    const differ = differences(assertions, arm, x64);
    expect(differ.slice(0, 25), `${ID}: ${differ.length} assertions give other bytes on x86_64 than on arm64`).toEqual([]);
  }, TIMEOUT);
});
