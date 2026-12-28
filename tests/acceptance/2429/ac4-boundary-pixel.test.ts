import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { AC, PLANT_ENV, REPO, TIMEOUT, failsNaming, inconclusive, leansFunction, none, onePixel, show, type Leans, type Rgb } from './helpers.ts';

const LINUX_IMAGE = 'node:24.22.0-bookworm-slim';
const UNDER: Rgb = [200, 161, 200];
const AT: Rgb = [200, 160, 200];
const NO_LEAN = { magenta: 0, green: 0, blue: 0 };
const MAGENTA_ONLY = { magenta: 1, green: 0, blue: 0 };

type Shares = { magenta: number; green: number; blue: number };
function boundaryProblems(under: Shares, at: Shares, where: string): string[] {
  const out: string[] = [];
  if (show(under) !== show(NO_LEAN)) out.push(`on ${where}, the pixel (200, 161, 200) reads ${show(under)}, not ${show(NO_LEAN)}: it leans`);
  if (show(at) !== show(MAGENTA_ONLY)) out.push(`on ${where}, the pixel (200, 160, 200) reads ${show(at)}, not ${show(MAGENTA_ONLY)}: it doesn't lean to magenta alone`);
  return out;
}
const sharesOf = (v: Awaited<ReturnType<Leans>>): Shares => ({ magenta: v.magenta, green: v.green, blue: v.blue });

async function onThisMachine(): Promise<string[]> {
  const leans = await leansFunction();
  return boundaryProblems(sharesOf(await leans(onePixel(UNDER))), sharesOf(await leans(onePixel(AT))), `${process.platform} ${process.arch}`);
}

const IN_CONTAINER = `const { leans } = await import('/repo/packages/jobs/meshgen/check/key.mjs');
const shares = [];
for (const b of process.argv.slice(1)) { const s = await leans(Buffer.from(b, 'base64')); shares.push({ magenta: s.magenta, green: s.green, blue: s.blue }); }
console.log(JSON.stringify({ platform: process.platform, arch: process.arch, shares }));`;

describe(`${AC[4]} the 40-of-255 boundary of a magenta lean reads the same on macOS arm64 and Linux x86_64`, () => {
  it(`${AC[4]} on macOS arm64, leans reads the 1 × 1 PNG of (200, 161, 200) as {magenta: 0, green: 0, blue: 0} and the one of (200, 160, 200) as {magenta: 1, green: 0, blue: 0}`, async () => {
    none(await onThisMachine(), 'the two boundary pixels');
    if (process.platform !== 'darwin' || process.arch !== 'arm64') inconclusive(`this half reads on macOS arm64, and ran on ${process.platform} ${process.arch}`);
  }, TIMEOUT);

  it(`${AC[4]} on Linux x86_64 (a linux/amd64 container of ${LINUX_IMAGE}, the checkout mounted read-only), leans reads the same two pixels the same way`, () => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    const r = spawnSync('docker', [
      'run', '--rm', '--pull', 'never', '--platform', 'linux/amd64', '--network', 'none', '-v', `${REPO}:/repo:ro`, LINUX_IMAGE,
      'node', '--input-type=module', '-e', IN_CONTAINER, onePixel(UNDER).toString('base64'), onePixel(AT).toString('base64'),
    ], { encoding: 'utf8', env, timeout: 600_000, killSignal: 'SIGKILL' });
    if (r.error) inconclusive(`Docker can't run here (${r.error.message}); Linux x86_64 runs in a linux/amd64 container`);
    if (r.status !== 0 && /No such image|Unable to find image|Cannot connect to the Docker daemon|docker daemon is not running/i.test(r.stderr)) {
      inconclusive(`no linux/amd64 ${LINUX_IMAGE} to run here, and this suite pulls nothing: ${r.stderr.trim().split('\n').slice(-1)[0]}; run: docker pull --platform linux/amd64 ${LINUX_IMAGE}`);
    }
    expect(r.status, `leans runs in the linux/amd64 container: ${r.stderr.slice(-2000)}`).toBe(0);
    const ran = JSON.parse(r.stdout.trim().split('\n').pop() ?? '{}') as { platform: string; arch: string; shares: Shares[] };
    expect(`${ran.platform} ${ran.arch}`, 'the container is Linux x86_64').toBe('linux x64');
    none(boundaryProblems(ran.shares[0]!, ran.shares[1]!, 'linux x64'), 'the two boundary pixels on Linux x86_64');
  }, TIMEOUT);

  it(`${AC[4]} planted key-lean-over-40, which counts a lean only over 40, reads (200, 160, 200) as leaning to no key, and the criterion catches it`, async () => {
    process.env[PLANT_ENV] = 'key-lean-over-40';
    try {
      failsNaming(await onThisMachine(), /\(200, 160, 200\) reads .*it doesn't lean to magenta alone/, 'the boundary pixels under key-lean-over-40');
    } finally {
      delete process.env[PLANT_ENV];
    }
  }, TIMEOUT);
});
