import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { transcriptReaders } from '@deepbuild/adapters';
import { openEvidenceStore } from '@deepbuild/evidence';
import { foldText, openRecordReader, type FoundMessage } from '@deepbuild/record';
import { lookup, type LookupRecord } from './lookup.js';

const [root, folder] = process.argv.slice(2);
if (!root || !folder) throw Error('usage: lookups.js <hub root> <folder>');
const evidence = await openEvidenceStore({ root: join(root, 'evidence'), readOnly: true });
const live = openRecordReader({ path: join(root, 'ledger.db') });
await live.backup(join(folder, 'ledger.db'));
live.close();
const record = openRecordReader({ path: join(folder, 'ledger.db'), evidence, readers: transcriptReaders });

const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
const filesUnder = (dir: string): string[] => {
  try { return readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)); } catch { return []; }
};
const fromAgentsOwnFiles: LookupRecord['findMessages'] = async (terms, sessions = []) => {
  const transcripts = [...filesUnder(join(homedir(), '.codex', 'sessions')), ...filesUnder(join(homedir(), '.claude', 'projects'))].filter((f) => f.endsWith('.jsonl'));
  const found: FoundMessage[] = [];
  for (const session of sessions) {
    const file = transcripts.find((f) => letters(basename(f, '.jsonl')).endsWith(letters(session)));
    if (!file) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, n) => {
      let e: { uuid?: string; payload?: { content?: { text?: string }[] }; message?: { content?: string | { text?: string }[] } };
      try { e = JSON.parse(line) as typeof e; } catch { return; }
      const parts = e.payload?.content ?? (typeof e.message?.content === 'string' ? [{ text: e.message.content }] : e.message?.content) ?? [];
      const text = parts.map((p) => p.text ?? '').join('\n');
      if (text && terms.every((forms) => forms.some((f) => foldText(text).includes(f)))) found.push({ session, id: e.uuid ?? `l${n}`, text, outside: false });
    });
  }
  return found;
};
const planted = process.env.DEEP_HUB_PLANT === 'commandk-reads-agent-files' ? { messages: fromAgentsOwnFiles } : {};

process.stdout.write('{"ready":true}\n');
for await (const line of createInterface({ input: process.stdin })) {
  let query = '';
  try { query = String((JSON.parse(line) as { query?: unknown }).query ?? ''); } catch { query = ''; }
  process.stdout.write(`${JSON.stringify(await lookup(record, query, planted))}\n`);
}
record.close();
