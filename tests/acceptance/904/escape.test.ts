import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, PLANTED, SHARE, TIMEOUT, URL, DESCRIPTION, cardFailures, exportShare, filesUnder, headOf, indexOf, keyOf, lampDoc, mentions, none, parseHtml,
  receiptOf, refusedUnwritten, show, textOf, useRun, wantCard,
} from './helpers.ts';

const run = useRun();
const HOSTILE = 'Lamp "</title><script>alert(1)</script> & <b>co</b>';
const EMAIL = 'lamp.owner.904@example.com';

function escapeFailures(planted?: string): string[] {
  const what = planted ? `the hostile title (planted ${planted})` : 'the hostile title';
  const { reply, out } = exportShare(run.bin(), run.dir(), lampDoc(), 'web', { ...SHARE, title: HOSTILE }, join(run.dir(), 'web'), what, planted);
  receiptOf('web', reply, what);
  const html = indexOf(out, what).toString('utf8');
  const head = headOf(parseHtml(html));
  const card = head.filter((e) => { const k = keyOf(e); return k !== null && k !== 'charset'; });
  const last = card.length ? Math.max(...card.map((e) => e.at)) : html.length;
  const f: string[] = [];
  const titles = head.filter((e) => e.name === 'title');
  if (titles.length !== 1) f.push(`${what}: the parsed head holds ${titles.length} titles, not one`);
  if (titles[0] && textOf(titles[0]) !== HOSTILE) f.push(`${what}: the title reads ${JSON.stringify(textOf(titles[0]))}, not ${JSON.stringify(HOSTILE)}`);
  const early = head.filter((e) => e.name === 'script' && e.at <= last);
  if (early.length) f.push(`${what}: the parsed head holds ${early.length} script(s) before the card's end, the first at byte ${early[0]!.at}`);
  f.push(...cardFailures(html, wantCard({ url: URL, title: HOSTILE, description: DESCRIPTION }), [], what));
  return f;
}

describe(`${AC[5]} a title holding "</title><script> is written escaped`, () => {
  it(`${AC[5]} the hostile title is written escaped: the parsed head holds exactly one title, reading the text as given, and no script before the card`, () => {
    none(escapeFailures(), 'the hostile title');
  }, TIMEOUT);

  it(`${AC[5]} a planted writer that skips escaping fails the escape check`, () => {
    const f = escapeFailures(PLANTED.unescaped);
    expect(f.length, `planted ${PLANTED.unescaped}: the escape check fails it`).toBeGreaterThan(0);
    expect(f.some((m) => /script|titles|title reads/.test(m)), `planted ${PLANTED.unescaped}: a failure names the title or the script: ${f.slice(0, 6).join(' | ')}`).toBe(true);
  }, TIMEOUT);
});

describe(`${AC[6]} a description holding an email address is refused by the redaction scan before anything is written`, () => {
  it(`${AC[6]} the description holding ${EMAIL} is refused, naming share.description, and no file is written; the same block without it exports`, () => {
    const what = 'the description with an email address';
    const { reply, out } = exportShare(run.bin(), run.dir(), lampDoc(), 'web', { ...SHARE, description: `Questions to ${EMAIL} please.` }, join(run.dir(), 'web'), what);
    refusedUnwritten(reply, out, what);
    expect(filesUnder(out).size, `${what}: nothing at out`).toBe(0);
    expect(mentions(reply, 'share.description') || mentions(reply, 'share/description'), `${what}: the refusal names the field share.description: ${show(reply, 1200)}`).toBe(true);
    const clean = exportShare(run.bin(), run.dir(), lampDoc(), 'web', SHARE, join(run.dir(), 'web'), 'the description without one');
    receiptOf('web', clean.reply, 'the description without one');
  }, TIMEOUT);
});
