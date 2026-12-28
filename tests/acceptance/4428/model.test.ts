import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO } from './helpers.ts';

const MODEL_DIR = join(REPO, 'formal', 'tla-perf');
const MODEL = join(MODEL_DIR, 'GlyphAtlasAndTextCost.tla');
const CONFIG = join(MODEL_DIR, 'GlyphAtlasAndTextCost.cfg');
const PLANTED_DIR = join(MODEL_DIR, 'planted');
const PLANTED = join(PLANTED_DIR, 'GlyphAtlasAndTextCostRing32.tla');
const PLANTED_CONFIG = join(PLANTED_DIR, 'GlyphAtlasAndTextCostRing32.cfg');
const INVARIANTS = ['NoFullPageReupload', 'NoVisibleGlyphThrash', 'O1RasterSizeLookup'];
const scratch = mkdtempSync(join(tmpdir(), 'deep-4428-tlc-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function javaRuns(java: string): boolean {
  const run = spawnSync(java, ['-version'], { encoding: 'utf8' });
  return run.status === 0;
}

function bundledJavas(): string[] {
  const root = '/private/tmp/tla';
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((d) => d.startsWith('jdk')).map((d) => join(root, d, 'Contents', 'Home', 'bin', 'java'));
}

function findTlc(): { java: string; jar: string } | string {
  const jars = [process.env['TLA2TOOLS_JAR'], '/private/tmp/tla/tla2tools.jar', join(REPO, 'formal', 'tla2tools.jar')].filter((p): p is string => !!p && existsSync(p));
  const javas = [process.env['TLA_JAVA'], process.env['JAVA_HOME'] && join(process.env['JAVA_HOME'], 'bin', 'java'), 'java', '/usr/bin/java', ...bundledJavas()].filter((p): p is string => !!p);
  const java = javas.find(javaRuns);
  if (!jars[0]) return 'no tla2tools.jar (set TLA2TOOLS_JAR)';
  if (!java) return 'no working Java runtime (set TLA_JAVA)';
  return { java, jar: jars[0] };
}

function requireTlc(): { java: string; jar: string } {
  const tlc = findTlc();
  if (typeof tlc === 'string') expect.fail(`INCONCLUSIVE: TLC cannot run: ${tlc}; this is not a pass`);
  return tlc;
}

function tlc(model: string, config: string): { status: number | null; out: string } {
  const { java, jar } = requireTlc();
  const run = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-deadlock', '-workers', '1', '-metadir', mkdtempSync(join(scratch, 'm-')), '-config', config, model], {
    cwd: join(model, '..'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL',
  });
  if (run.error) throw Error(`TLC: ${run.error.message}`);
  return { status: run.status, out: `${run.stdout}\n${run.stderr}` };
}

const distinctStates = (out: string): number => Number(/(\d[\d,]*) distinct states found/.exec(out)?.[1]?.replaceAll(',', '') ?? '0');

function invariantsOf(config: string): string[] {
  const text = readFileSync(config, 'utf8');
  const names: string[] = [];
  for (const m of text.matchAll(/\bINVARIANTS?\b([\s\S]*?)(?=\n\s*[A-Z_]{4,}\b|$)/g)) names.push(...m[1]!.split(/\s+/).filter(Boolean));
  return names;
}

function passFault(run: { status: number | null; out: string }): string {
  if (/is violated/.test(run.out) || /Error:/.test(run.out)) return `TLC found a violation: ${run.out.split('\n').filter((l) => /violated|Error/.test(l)).slice(0, 4).join(' | ')}`;
  if (run.status !== 0) return `TLC exited ${run.status}: ${run.out.slice(-1500)}`;
  if (!/No error has been found/.test(run.out)) return `TLC did not report "No error has been found": ${run.out.slice(-1500)}`;
  if (distinctStates(run.out) < 2) return `the model explored ${distinctStates(run.out)} distinct states, so it checks nothing`;
  return '';
}

describe('AC1 GlyphAtlasAndTextCost.tla passes with 0 violations', () => {
  it('AC1 formal/tla-perf/GlyphAtlasAndTextCost.tla and its .cfg check NoFullPageReupload, NoVisibleGlyphThrash and O1RasterSizeLookup', () => {
    expect(existsSync(MODEL), `the model exists at ${MODEL.replace(REPO, '<checkout>')}`).toBe(true);
    expect(existsSync(CONFIG), `its config exists at ${CONFIG.replace(REPO, '<checkout>')}`).toBe(true);
    const names = invariantsOf(CONFIG);
    for (const name of INVARIANTS) expect(names, `the config checks ${name}`).toContain(name);
    const text = readFileSync(MODEL, 'utf8');
    for (const name of INVARIANTS) expect(text, `the model defines ${name}`).toMatch(new RegExp(`^\\s*${name}\\s*==`, 'm'));
  });

  it('AC1 TLC checks GlyphAtlasAndTextCost.tla with 0 violations over more than one state', () => {
    expect(existsSync(MODEL) && existsSync(CONFIG), 'the model and its config exist').toBe(true);
    expect(passFault(tlc(MODEL, CONFIG)), 'TLC on the model').toBe('');
  }, 900_000);

  it('AC1 the planted RING = 32 model fails NoFullPageReupload with a trace uploading a 1,048,576-byte page', () => {
    expect(existsSync(PLANTED) && existsSync(PLANTED_CONFIG), `the planted model and config exist at ${PLANTED.replace(REPO, '<checkout>')}`).toBe(true);
    const run = tlc(PLANTED, PLANTED_CONFIG);
    expect(passFault(run), 'the planted ring model must not pass').not.toBe('');
    expect(run.out, 'TLC names the violated invariant').toMatch(/Invariant NoFullPageReupload is violated/);
    expect(run.out, 'its trace reaches a whole-page upload').toMatch(/uploadedBytes = 1048576/);
  }, 900_000);
});
