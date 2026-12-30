import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { constants, homedir } from 'node:os';
import { canonicalize, type JsonValue } from '@deepbuild/contracts';
import { scrubText } from '@deepbuild/evidence';

const STDERR_KEPT_BYTES = 64 * 1024;
const STDERR_READ_BYTES = 2 * STDERR_KEPT_BYTES;

export type Reproducer = { json: JsonValue } | { file: string };
export interface HelperEnd { exit: number | null; signal: NodeJS.Signals | null; reason: 'exited' | 'timeout' }
type HelperName = 'canvas_core' | 'decode_worker';
interface LastCall { sent: () => string | Promise<string>; revisions: () => Promise<string | null>; reproducer: () => Promise<Reproducer>; session?: string }
interface HelperDeath extends HelperEnd { helper: HelperName; build: Promise<string>; last: LastCall | undefined; stderr: StderrTail }
export interface KeptCrash { event: string; helper: HelperName; build: string; reason: HelperEnd['reason']; call: string | null; sent: string | null; revisions: string | null }
interface CrashRecord {
  held(): readonly string[];
  keepText(text: string, source: string, session?: string): Promise<string>;
  keepFile(file: string, source: string): Promise<string>;
  append(crash: Omit<KeptCrash, 'event'> & { exit: number | null; signal: number | null; stderr: string }): Promise<string>;
  kept(): Promise<KeptCrash[]>;
}

export class StderrTail {
  private chunks: Buffer[] = [];
  private held = 0;
  private total = 0;

  add(chunk: Buffer): void {
    this.chunks.push(chunk);
    this.held += chunk.length;
    this.total += chunk.length;
    while (this.held - this.chunks[0]!.length >= STDERR_READ_BYTES) this.held -= this.chunks.shift()!.length;
  }

  last(characters: number): string { return Buffer.concat(this.chunks).toString('utf8').slice(-characters); }

  text(scrub: (text: string) => string): string {
    const scrubbed = Buffer.from(scrub(Buffer.concat(this.chunks).toString('utf8')));
    if (this.total <= STDERR_KEPT_BYTES && scrubbed.length <= STDERR_KEPT_BYTES) return scrubbed.toString('utf8');
    const note = `[truncated: the last ${STDERR_KEPT_BYTES} of ${this.total} bytes]\n`;
    let from = scrubbed.length - Math.min(scrubbed.length, STDERR_KEPT_BYTES - Buffer.byteLength(note));
    while (from < scrubbed.length && (scrubbed[from]! & 0xc0) === 0x80) from += 1;
    return note + scrubbed.subarray(from).toString('utf8');
  }
}

const OWN_HOME = new RegExp(`${homedir().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-])`, 'g');
const ANY_HOME = /\/(?:Users|home)\/[\w.-]+/g;
const failed = (what: string, error: unknown): void => { process.stderr.write(`deep hub: ${what}: ${error instanceof Error ? error.message : String(error)}\n`); };
export const hashOf = (value: unknown): string => createHash('sha256').update(canonicalize(JSON.parse(JSON.stringify(value)) as JsonValue)).digest('hex');

export class HelperCrashes {
  private readonly digests = new Map<string, Promise<string>>();
  private known: Promise<KeptCrash[]> | undefined;

  constructor(private readonly record: CrashRecord) {}

  private readonly scrub = (text: string): string => scrubText(text.replace(OWN_HOME, '~').replace(ANY_HOME, '~'), { env: process.env as Record<string, string>, held: this.record.held() });

  async died({ helper, build: ran, last, stderr, exit, signal, reason }: HelperDeath): Promise<KeptCrash | undefined> {
    try {
      const build = await ran;
      const known = await this.crashes();
      const kept = (last && await this.keep(helper, last)) ?? { call: null, sent: null, revisions: null };
      const said = await this.record.keepText(stderr.text(this.scrub), `${helper} standard error`);
      const event = await this.record.append({ helper, build, ...kept, exit, signal: signal === null ? null : constants.signals[signal], reason, stderr: said });
      const crash = { event, helper, build, reason, ...kept };
      known.push(crash);
      return crash;
    } catch (error) {
      failed(`the end of the ${helper} was not recorded`, error);
      return undefined;
    }
  }

  private async keep(helper: HelperName, { sent, revisions, reproducer, session }: LastCall): Promise<Pick<KeptCrash, 'call' | 'sent' | 'revisions'> | undefined> {
    const source = `${helper} reproducer`;
    try {
      const made = await reproducer();
      const call = 'file' in made ? await this.record.keepFile(made.file, source) : await this.record.keepText(this.scrub(Buffer.from(canonicalize(made.json)).toString('utf8')), source, session);
      return { call, sent: await sent(), revisions: await revisions() };
    } catch (error) {
      failed(`the ${source} was not kept`, error);
      return undefined;
    }
  }

  async refusing(helper: HelperName, build: () => Promise<string>, sent: () => string | Promise<string>, revisions: () => Promise<string | null>): Promise<KeptCrash | undefined> {
    try {
      const kept = (await this.crashes()).filter((crash) => crash.helper === helper && crash.call !== null);
      if (!kept.length) return undefined;
      const hash = await sent();
      const same = kept.filter((crash) => crash.sent === hash);
      if (!same.length) return undefined;
      const [current, at] = [await build(), await revisions()];
      return same.find((crash) => crash.build === current && crash.revisions === at);
    } catch (error) {
      failed(`the kept crashes of the ${helper} were not read`, error);
      return undefined;
    }
  }

  private crashes(): Promise<KeptCrash[]> {
    return (this.known ??= this.record.kept().catch((error: unknown) => { this.known = undefined; throw error; }));
  }

  async buildOf(program: string): Promise<string> {
    const { ino, size, mtimeMs } = statSync(program);
    const key = `${program}:${ino}:${size}:${mtimeMs}`;
    const held = this.digests.get(key) ?? digestOf(program);
    this.digests.set(key, held);
    held.catch(() => this.digests.delete(key));
    return held;
  }
}

export async function digestOf(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}
