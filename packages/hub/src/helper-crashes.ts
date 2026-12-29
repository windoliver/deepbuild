import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { constants, homedir } from 'node:os';
import { canonicalize, type JsonValue } from '@deepbuild/contracts';
import { scrubText } from '@deepbuild/evidence';

const STDERR_KEPT_BYTES = 64 * 1024;
const STDERR_READ_BYTES = 2 * STDERR_KEPT_BYTES;

export type Reproducer = { json: JsonValue } | { file: string };
export interface HelperEnd { exit: number | null; signal: NodeJS.Signals | null; reason: 'exited' | 'timeout' }
interface HelperDeath extends HelperEnd { helper: HelperName; program: string; call: Reproducer | undefined; stderr: StderrTail }
type HelperName = 'canvas_core' | 'decode_worker';
export interface KeptCrash { event: string; helper: HelperName; build: string; call: string | null }
interface CrashRecord {
  held(): readonly string[];
  keepText(text: string, source: string): Promise<string>;
  keepFile(file: string, source: string): Promise<string>;
  append(crash: Omit<KeptCrash, 'event'> & Omit<HelperEnd, 'signal'> & { signal: number | null; stderr: string }): Promise<string>;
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
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

export class HelperCrashes {
  private readonly digests = new Map<string, Promise<string>>();
  private known: Promise<KeptCrash[]> | undefined;

  constructor(private readonly record: CrashRecord) {}

  private readonly scrub = (text: string): string => scrubText(text.replace(OWN_HOME, '~').replace(ANY_HOME, '~'), { env: process.env as Record<string, string>, held: this.record.held() });
  private text(call: JsonValue): string { return this.scrub(Buffer.from(canonicalize(call)).toString('utf8')); }

  async died({ helper, program, call, stderr, exit, signal, reason }: HelperDeath): Promise<KeptCrash> {
    const build = await this.buildOf(program);
    const known = await this.crashes();
    const kept = call === undefined ? null : 'file' in call ? await this.record.keepFile(call.file, `${helper} reproducer`) : await this.record.keepText(this.text(call.json), `${helper} reproducer`);
    const said = await this.record.keepText(stderr.text(this.scrub), `${helper} standard error`);
    const event = await this.record.append({ helper, build, call: kept, exit, signal: signal === null ? null : constants.signals[signal], reason, stderr: said });
    const crash = { event, helper, build, call: kept };
    known.push(crash);
    return crash;
  }

  async refusing(helper: HelperName, program: () => string, call: () => Promise<Reproducer>): Promise<KeptCrash | undefined> {
    const crashes = (await this.crashes()).filter((crash) => crash.helper === helper);
    if (!crashes.length) return undefined;
    const build = await this.buildOf(program());
    const ofBuild = crashes.filter((crash) => crash.build === build);
    if (!ofBuild.length) return undefined;
    const sent = await call();
    const hash = 'file' in sent ? await digestOf(sent.file) : sha256(this.text(sent.json));
    return ofBuild.find((crash) => crash.call === hash);
  }

  private crashes(): Promise<KeptCrash[]> {
    return (this.known ??= this.record.kept().catch((error: unknown) => { this.known = undefined; throw error; }));
  }

  private buildOf(program: string): Promise<string> {
    const { ino, size, mtimeMs } = statSync(program);
    const key = `${program}:${ino}:${size}:${mtimeMs}`;
    const held = this.digests.get(key) ?? digestOf(program);
    this.digests.set(key, held);
    held.catch(() => this.digests.delete(key));
    return held;
  }
}

async function digestOf(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}
