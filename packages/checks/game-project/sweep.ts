import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DAY = 86_400_000;
export const KEPT_FOR_MS = 7 * DAY;

interface Event { id: string; kind: string; data: Record<string, unknown> }
export interface RecordReader { query(filter: { kinds: string[] }): Promise<Event[]> }

export const buildsFolder = (): string => join(homedir(), '.deepbuild', 'builds');
const receiptsFolder = (): string => join(homedir(), '.deepbuild', 'game-project', 'receipts');

export const writing = new Set<string>();

export async function noteReceipt(line: string, entry: { project: string; package: string }): Promise<void> {
  const readout = createHash('sha256').update(`${line}\n`).digest('hex');
  await mkdir(receiptsFolder(), { recursive: true });
  const file = join(receiptsFolder(), `${readout}.json`);
  const part = `${file}.${randomBytes(8).toString('hex')}`;
  await writeFile(part, JSON.stringify(entry));
  await rename(part, file);
}

function receiptOf(readout: unknown): { project: string; package: string } | undefined {
  if (typeof readout !== 'string' || !/^[0-9a-f]{64}$/.test(readout)) return undefined;
  try {
    return JSON.parse(readFileSync(join(receiptsFolder(), `${readout}.json`), 'utf8')) as { project: string; package: string };
  } catch {
    return undefined;
  }
}

async function named(record: RecordReader): Promise<Set<string>> {
  const events = await record.query({ kinds: ['claim.made', 'run.started', 'run.finished', 'landing.made'] });
  const claims = new Map<string, { task: string; attempt: number }>();
  const current = new Map<string, number>();
  const runsOf = new Map<string, unknown[]>();
  const started = new Map<string, string>();
  const landings: { claim: string; repo: string }[] = [];
  for (const { id, kind, data } of events) {
    if (kind === 'claim.made') {
      const task = String(data['task_ref']), attempt = Number(data['attempt']);
      claims.set(`claim:${id}`, { task, attempt });
      current.set(task, Math.max(attempt, current.get(task) ?? -Infinity));
    } else if (kind === 'run.started') started.set(String(data['run']), String(data['claim']));
    else if (kind === 'run.finished' && data['outcome'] === 'passed') {
      const claim = started.get(String(data['run']));
      if (claim) runsOf.set(claim, [...(runsOf.get(claim) ?? []), ...(Array.isArray(data['evidence']) ? data['evidence'] : [])]);
    } else if (kind === 'landing.made' && data['step'] === 'landed' && typeof data['claim'] === 'string') landings.push({ claim: data['claim'], repo: String(data['repo']) });
  }
  const packagesOf = (claim: string) => (runsOf.get(claim) ?? []).flatMap((readout) => {
    const receipt = receiptOf(readout);
    return receipt ? [receipt] : [];
  });
  const landed = new Set(landings.flatMap(({ claim }) => {
    const of = claims.get(claim);
    return of ? [`${of.task}\0${of.attempt}`] : [];
  }));
  const keep = new Set<string>();
  for (const [claim, { task, attempt }] of claims) {
    if (attempt === current.get(task) && !landed.has(`${task}\0${attempt}`)) for (const p of packagesOf(claim)) keep.add(p.package);
  }
  const onMain = new Map<string, string>();
  for (const { claim, repo } of landings) for (const p of packagesOf(claim)) onMain.set(`${repo}\0${p.project}`, p.package);
  for (const p of onMain.values()) keep.add(p);
  return keep;
}

export async function sweep(record: RecordReader, now: number): Promise<void> {
  const folder = buildsFolder();
  if (!existsSync(folder)) return;
  const old = readdirSync(folder).flatMap((name) => {
    const at = statSync(join(folder, name), { throwIfNoEntry: false });
    return at?.isFile() && now - at.mtimeMs > KEPT_FOR_MS ? [{ name, at: at.mtimeMs }] : [];
  }).sort((a, b) => a.at - b.at);
  if (!old.length) return;
  const keep = await named(record);
  for (const { name } of old) {
    if (keep.has(name.replace(/\.pck$/, '')) || writing.has(name)) continue;
    const at = statSync(join(folder, name), { throwIfNoEntry: false });
    if (at && now - at.mtimeMs > KEPT_FOR_MS) unlinkSync(join(folder, name));
  }
  for (const entry of existsSync(receiptsFolder()) ? readdirSync(receiptsFolder()) : []) {
    const receipt = receiptOf(entry.replace(/\.json$/, ''));
    if (receipt && !existsSync(join(folder, `${receipt.package}.pck`))) unlinkSync(join(receiptsFolder(), entry));
  }
}
