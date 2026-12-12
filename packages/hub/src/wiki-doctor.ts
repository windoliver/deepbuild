import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Item } from './doctor-item.js';
import { activePlant as plant } from './plant.js';

const ITEM = 'wiki.pages';
const AGENT = 'deepbuild';
type Reader = import('@deepbuild/record').RecordReader;

async function wholeHistory(record: Reader): Promise<number> {
  let size = 0;
  for (const session of await record.archived()) for (const m of (await record.transcript(session)) ?? []) size += m.text.length;
  return size;
}

async function pagesOverSources(record: Reader): Promise<{ page: string; claims: number; sources: number }[]> {
  const rows = (await record.raw(`SELECT c.page AS page, c.text AS text, l.evidence AS evidence FROM wiki_claims c JOIN learned_layer l ON l.handle = c.change WHERE c.state = 'in force' AND c.page NOT LIKE 'questions/%'`)) as { page: string; text: string; evidence: string | null }[];
  const pages = new Map<string, { claims: number; cited: Set<string> }>();
  for (const r of rows) {
    const page = pages.get(r.page) ?? pages.set(r.page, { claims: 0, cited: new Set() }).get(r.page)!;
    page.claims += r.text.length;
    for (const e of r.evidence ? (JSON.parse(r.evidence) as { at?: unknown }[]) : []) if (typeof e.at === 'string') page.cited.add(e.at);
  }
  if (plant() === 'doctor-whole-wiki') {
    const claims = [...pages.values()].reduce((n, p) => n + p.claims, 0);
    const history = await wholeHistory(record);
    return claims > history ? [{ page: 'the whole wiki', claims, sources: history }] : [];
  }
  const sizes = new Map<string, number>();
  const out: { page: string; claims: number; sources: number }[] = [];
  for (const [page, { claims, cited }] of [...pages].sort(([a], [b]) => a.localeCompare(b))) {
    let sources = 0;
    for (const at of cited) {
      if (!sizes.has(at)) sizes.set(at, (await record.resolve(at))?.text.length ?? 0);
      sources += sizes.get(at)!;
    }
    if (claims > sources) out.push({ page, claims, sources });
  }
  return out;
}

export async function wikiItems(root: string): Promise<Item[]> {
  if (!existsSync(join(root, 'ledger.db'))) return [];
  const [{ openRecordReader }, { openEvidenceStore }, { transcriptReaders }] = await Promise.all([import('@deepbuild/record'), import('@deepbuild/evidence'), import('@deepbuild/adapters')]);
  const evidence = await openEvidenceStore({ root: join(root, 'evidence'), readOnly: true });
  const record = openRecordReader({ path: join(root, 'ledger.db'), evidence, readers: transcriptReaders });
  let over: { page: string; claims: number; sources: number }[];
  try { over = await pagesOverSources(record); } finally { record.close(); }
  if (!over.length) return [{ item: ITEM, agent: AGENT, code: 'healthy', level: 'ok', evidence: 'no wiki page holds more claim text than the sources it cites', fix: 'Nothing to do.' }];
  return over.map((p) => ({
    item: ITEM, agent: AGENT, code: 'page_restates_sources', level: 'warn',
    evidence: `${p.page.startsWith('the ') ? p.page : `the wiki page ${p.page}.md`} holds ${p.claims} characters of claim text, more than the ${p.sources} characters of the sources it cites, so it restates them and condenses nothing`,
    fix: `Read ${p.page.startsWith('the ') ? 'the wiki' : `${p.page}.md`} and take out what only repeats its sources; \`deep read wiki:<page>#<claim>\` shows a claim with its sources.`,
  }));
}
