import { createHash, randomBytes } from 'node:crypto';
import { constants, createReadStream, existsSync } from 'node:fs';
import { chmod, copyFile, cp, mkdir, mkdtemp, readdir, readlink, realpath, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, posix, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { CheckContext, CheckResult, Failure } from '@deepbuild/conformance';
import { ENGINE, PINS, type Pin } from './engine.ts';
import { buildsFolder, noteReceipt, writing } from './sweep.ts';
import { duplicateUids } from './uids.ts';

export const KIND = 'game.build';

export interface BuildInput { project: string; preset: string }
interface Receipt {
  engine: { version: string; sha256: string };
  project: string;
  preset: string;
  inputs: { path: string; sha256: string }[];
  steps: { step: string; ended: string }[];
  package: { sha256: string; bytes: number } | null;
}

const NOT_THE_PROJECTS = new Set<string>([ENGINE.cacheFolder, '.git']);
const ERROR_LINE = /^(?:[A-Z]+ )*ERROR: /;
const SCRIPT_PLACE = /res:\/\/([^()]+):(\d+)\)/;

async function hashOf(file: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

async function inputsIn(folder: string): Promise<Receipt['inputs']> {
  const inputs: Receipt['inputs'] = [];
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const file = join(entry.parentPath, entry.name);
    const sha256 = entry.isSymbolicLink() ? createHash('sha256').update(await readlink(file)).digest('hex') : await hashOf(file);
    inputs.push({ path: relative(folder, file).split(sep).join('/'), sha256 });
  }
  return inputs.sort((a, b) => (a.path < b.path ? -1 : 1));
}

function errorsIn(stderr: string, pin: Pin): string[] {
  const lines = stderr.split('\n').map((line) => line.trim());
  const errors = lines.flatMap((line, i) => (ERROR_LINE.test(line) ? [lines[i + 1]?.startsWith('at: ') ? `${line} ${lines[i + 1]}` : line] : []));
  return [...new Set(errors)].filter((error) => !pin.ownErrors.includes(error));
}

const failure = (message: string, file = '', line = 0): Failure => ({ test: KIND, file, line, stack: null, assertion: false, message });
const unread = (outcome: CheckResult['outcome'], message: string): CheckResult => ({ outcome, testsRun: 0, failures: [failure(message)], evidence: [], read: [], mask: null });

const PLATFORM = `${process.platform} ${process.arch}`;

async function engineFile(pin: Pin): Promise<{ file: string } | { blocked: string }> {
  const file = join(homedir(), '.deepbuild', 'fetched', ...pin.path.split('/'));
  const needs = `the ${ENGINE.version} engine for ${PLATFORM} from ${pin.url} with the SHA-256 ${pin.sha256}`;
  const named = `~/.deepbuild/fetched/${pin.path}`;
  if (!existsSync(file)) return { blocked: `BLOCKED: ${named} is absent; it needs ${needs}` };
  const held = await hashOf(file);
  return held === pin.sha256 ? { file } : { blocked: `BLOCKED: ${named} holds other bytes, SHA-256 ${held}; it needs ${needs}` };
}

export async function build(input: BuildInput, ctx: CheckContext): Promise<CheckResult> {
  const { host } = ctx;
  if (!host) return unread('missing', `BLOCKED: ${KIND} starts the engine only through the supervisor, and it was given none`);
  const ends = performance.now() + ctx.deadline - Math.min(10_000, ctx.deadline / 10);
  const source = join(ctx.checkout, input.project);
  if (!existsSync(join(source, 'project.godot'))) return unread('failed', `${posix.join(input.project, 'project.godot')} isn't in the checkout`);
  const pin = PINS[PLATFORM];
  if (!pin) return unread('missing', `BLOCKED: the ${ENGINE.version} engine is pinned for ${Object.keys(PINS).join(', ')}, and not for ${PLATFORM}`);
  const engine = await engineFile(pin);
  if ('blocked' in engine) return unread('missing', engine.blocked);

  const work = await realpath(await mkdtemp(join(tmpdir(), 'deepbuild-game-')));
  const project = join(work, 'project'), unpacked = join(work, 'engine'), exported = join(work, 'export.pck'), loader = join(work, 'load-every-script.gd');
  const builds = buildsFolder(), arriving = join(builds, `${basename(work)}.pck`);
  let delivered: string | undefined;

  const launch = async (name: string, argv: string[], read: string[]): Promise<{ ended: string; stderr: string }> => {
    const run = `run:${randomBytes(16).toString('hex')}`;
    const home = join(work, `home-${name}`);
    await mkdir(home);
    const stderr: Buffer[] = [];
    await host.start({
      run, argv, cwd: work, inherit: false,
      env: { HOME: home, TMPDIR: home, LANG: 'en_US.UTF-8' },
      grant: { read, write: [work] },
      output: { stdout: () => undefined, stderr: (chunk) => { stderr.push(chunk); } },
    });
    let late = false;
    const timer = setTimeout(() => { late = true; void host.signal(run, 'SIGKILL').catch(() => undefined); }, Math.max(1, ends - performance.now()));
    const exit = await host.wait(run).finally(() => clearTimeout(timer));
    return { ended: late ? 'deadline' : exit.signal ? `signal ${exit.signal}` : `exit ${exit.code}`, stderr: Buffer.concat(stderr).toString('utf8') };
  };

  const freshEditorData = async (): Promise<void> => {
    const docs = join(unpacked, ENGINE.docsCache.path);
    await rm(join(unpacked, ENGINE.editorData), { recursive: true, force: true });
    await mkdir(dirname(docs), { recursive: true });
    await writeFile(docs, Buffer.from(ENGINE.docsCache.base64, 'base64'));
  };

  try {
    await cp(source, project, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE, filter: (path) => path === source || !NOT_THE_PROJECTS.has(basename(path)) });
    const receipt: Receipt = { engine: { version: ENGINE.version, sha256: pin.sha256 }, ...input, inputs: await inputsIn(project), steps: [], package: null };
    const result = (outcome: CheckResult['outcome'], failures: Failure[]): CheckResult => ({
      outcome, testsRun: 1, failures, evidence: [], read: receipt.inputs.map(({ path }) => posix.join(input.project, path)), mask: null, readout: [JSON.stringify(receipt)],
    });

    const duplicates = (await duplicateUids(project)).map(({ uid, owners }) => ({ uid, owners: owners.map((path) => posix.join(input.project, path)) }));
    if (duplicates.length) return result('failed', duplicates.map(({ uid, owners }) => failure(`${owners.join(' and ')} each declare the project UID ${uid}, which only one resource may hold`, owners[0])));

    await mkdir(unpacked);
    const unpacking = await launch('unpack', pin.unpack(engine.file, unpacked), [engine.file]);
    if (unpacking.ended !== 'exit 0') return result('stopped', [failure(`unpacking the engine ended with ${unpacking.ended}: ${unpacking.stderr.trim()}`)]);
    const program = join(unpacked, ...pin.program.split('/'));
    if (!existsSync(program)) return unread('missing', `BLOCKED: ~/.deepbuild/fetched/${pin.path} holds no ${pin.program}, the program of the ${ENGINE.version} engine for ${PLATFORM}`);
    await chmod(program, 0o755);

    await writeFile(join(unpacked, pin.selfContained), '');
    await writeFile(loader, ENGINE.loadEveryScript);
    const steps = [['import', ['--import']], ['export', ['--export-pack', input.preset, exported]], ['scripts', ['--script', loader]]] as const;
    for (const [step, args] of steps) {
      await freshEditorData();
      const { ended, stderr } = await launch(step, [program, '--headless', '--disable-crash-handler', '--path', project, ...args], []);
      receipt.steps.push({ step, ended });
      if (ended === 'deadline') return result('overran', [failure(`the engine's ${step} was still running at the deadline of ${ctx.deadline} ms`)]);
      if (ended.startsWith('signal')) return result('stopped', [failure(`the engine's ${step} ended on ${ended}`)]);
      const errors = errorsIn(stderr, pin).map((error) => {
        const [, file, line] = SCRIPT_PLACE.exec(error) ?? [];
        return failure(`the engine's ${step} printed ${error}`, file && posix.join(input.project, file), Number(line ?? 0));
      });
      if (ended !== 'exit 0') errors.push(failure(`the engine's ${step} ended with ${ended}`));
      if (errors.length) return result('failed', errors);
      if (step !== 'export') continue;
      if (!existsSync(exported)) return result('failed', [failure('the engine\'s export exited 0 and wrote no package')]);
      await mkdir(builds, { recursive: true });
      writing.add(basename(arriving));
      await copyFile(exported, arriving);
    }

    const sha256 = await hashOf(arriving);
    delivered = `${sha256}.pck`;
    writing.add(delivered);
    const now = new Date();
    await utimes(arriving, now, now);
    await rename(arriving, join(builds, delivered));
    receipt.package = { sha256, bytes: (await stat(exported)).size };
    await noteReceipt(JSON.stringify(receipt), { project: input.project, package: sha256 });
    return result('passed', []);
  } finally {
    await rm(arriving, { force: true });
    writing.delete(basename(arriving));
    if (delivered) writing.delete(delivered);
    await rm(work, { recursive: true, force: true, maxRetries: 3 });
  }
}
