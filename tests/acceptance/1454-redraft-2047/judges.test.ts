import { describe, expect, it } from 'vitest';
import { tasteCall, type Taste } from '../1002/first-screen-redraft/window.ts';
import type { Line, Picture } from '../1454/helpers.ts';
import {
  coverProblem, drawnFailures, FAINT, KIT, LEDGER, listFailures, loadedFailures, openedFailures, refusedFailures, refusedInstallFailures, suiteReading, tagOf,
  type Reported,
} from './helpers.ts';

const picture: Picture = { path: 'none', width: 3024, height: 1964, at: () => [0, 0, 0] };
const line = (text: string, x = 1200): Line => ({ text, box: [x, 400, 600, 40] });
const NOTICE = `${FAINT.view} didn't load: ${KIT} reads "FAIL"`;
const test = (title: string, status: string, said?: string): Reported => ({ ancestorTitles: ['suite'], title, status, ...(said ? { failureMessages: [said] } : {}) });
const tag = `#${1002}.${'0123abcd'}`;

describe('#1454 redraft: what each judge fails, on written readings', () => {
  it('⌘K listing: both entries on tree and pixels pass; a list with no command fails naming the command', () => {
    const both = [LEDGER.pageEntry, LEDGER.command];
    expect(listFailures({ names: both, lines: both.map((t) => line(t)) })).toEqual([]);
    const said = listFailures({ names: [LEDGER.pageEntry], lines: [line(LEDGER.pageEntry)] });
    expect(said.length).toBe(2);
    expect(said.join('\n')).toContain(`no command named "${LEDGER.command}"`);
    expect(listFailures({ names: both, lines: [] }).length).toBe(2);
  });

  it('the opened page: its words on the page pass; a page with no parameter, words in the list, or ⌘K left open fail', () => {
    expect(openedFailures({ names: [], lines: [line(LEDGER.pageText)], picture })).toEqual([]);
    expect(openedFailures({ names: [], lines: [line('Ledger page with no book')], picture }).join('\n')).toContain('didn\'t fill the page');
    expect(openedFailures({ names: [], lines: [line(LEDGER.pageText, 100)], picture }).join('\n')).toContain('in the list, not the page');
    expect(openedFailures({ names: [LEDGER.pageEntry], lines: [line(LEDGER.pageText)], picture }).join('\n')).toContain('stayed open');
  });

  it('the installed panel: drawn on the page passes; absent fails naming its words', () => {
    expect(drawnFailures({ names: [], lines: [line(LEDGER.panelText)], picture })).toEqual([]);
    expect(drawnFailures({ names: [], lines: [line('Home')], picture }).join('\n')).toContain(LEDGER.panelText);
  });

  it('the refused panel: a notice naming it and its kit passes; drawn, listed in ⌘K, or no kit named fail', () => {
    expect(refusedFailures({ names: [NOTICE], lines: [] })).toEqual([]);
    expect(refusedFailures({ names: [], lines: [line(NOTICE)] })).toEqual([]);
    expect(refusedFailures({ names: [NOTICE], lines: [line(FAINT.clear)] }).join('\n')).toContain('loaded anyway');
    expect(refusedFailures({ names: [NOTICE, FAINT.view], lines: [] }).join('\n')).toContain('⌘K lists its page');
    expect(refusedFailures({ names: [`${FAINT.view} didn't load: "FAIL"`], lines: [] }).join('\n')).toContain(`naming its kit ${KIT}`);
    expect(refusedFailures({ names: [], lines: [] }).length).toBe(1);
  });

  it('deep install: a loaded package passes; a refused one must name the kit, the panel and that it is not loaded', () => {
    expect(loadedFailures('it', { code: 0, said: 'Installed blind/ledger@1.0.0\n' })).toEqual([]);
    expect(loadedFailures('it', { code: 1, said: 'It is not loaded: x' }).length).toBe(2);
    expect(refusedInstallFailures({ code: 1, said: `Installed ${FAINT.id}@1.0.0\nIt is not loaded: ${FAINT.view} reads FAIL on ${KIT}: low_contrast` })).toEqual([]);
    expect(refusedInstallFailures({ code: 0, said: `Installed ${FAINT.id}@1.0.0\n` }).length).toBe(3);
  });

  it('a locked screen, a window off screen and a covered window each read as a problem; a clear one as none', () => {
    expect(coverProblem({ locked: false, onscreen: true, covered: 0 })).toBe(null);
    expect(coverProblem({ locked: true, onscreen: true, covered: 0 })).toContain('locked');
    expect(coverProblem({ locked: false, onscreen: false, covered: 0 })).toContain('on no screen');
    expect(coverProblem({ locked: false, onscreen: true, covered: 0.4 })).toContain('covers 40%');
  });

  it('another suite\'s run: tagged passes hold; a failure, a skip, no tagged test, BLOCKED and INCONCLUSIVE each read as what they are', () => {
    expect(tagOf(1002).test(tag)).toBe(true);
    expect(tagOf(994).test(tag)).toBe(false);
    const read = (tests: Reported[]) => suiteReading({ tests, said: 'output' }, 1002, 'file');
    expect(read([test(`${tag} holds`, 'passed'), test('untagged', 'failed', 'x')])).toEqual({ failures: [], tagged: 1 });
    expect(read([test(`${tag} holds`, 'passed'), test(`${tag} breaks`, 'failed', 'the count reads 0')]).failures.join('\n')).toContain('the count reads 0');
    expect(read([test(`${tag} holds`, 'passed'), test(`${tag} later`, 'skipped')]).failures.join('\n')).toContain('did not run');
    expect(read([test('untagged', 'passed')]).blocked).toContain('ran no test tagged');
    expect(read([test(`${tag} later`, 'skipped')]).blocked).toContain('ran no test tagged');
    expect(read([test(`${tag} holds`, 'passed'), test(`${tag} stops`, 'failed', 'Error: BLOCKED: no Accessibility')]).blocked).toContain('BLOCKED');
    expect(read([test(`${tag} holds`, 'passed'), test(`${tag} late`, 'failed', 'INCONCLUSIVE: loaded')]).inconclusive).toContain('INCONCLUSIVE');
    const mixed = read([test(`${tag} late`, 'failed', 'INCONCLUSIVE: loaded'), test(`${tag} breaks`, 'failed', 'wrong')]);
    expect([mixed.inconclusive, mixed.failures.length]).toEqual([undefined, 2]);
  });

  it('the taste call: none recorded, no person, or other pictures never pass; looks_wrong fails', () => {
    const files = { 'commands.png': 'a' };
    const call = (taste: Taste, got = files): string => {
      try { tasteCall(taste, got); return 'held'; } catch (error) { return (error as Error).message; }
    };
    expect(call({ verdict: null })).toContain('INCONCLUSIVE');
    expect(call({ verdict: 'looks_right', files })).toContain('INCONCLUSIVE');
    expect(call({ verdict: 'looks_right', who: 'a person', when: '2026-11-30', files: { 'commands.png': 'b' } })).toContain('INCONCLUSIVE');
    expect(call({ verdict: 'looks_wrong', who: 'a person', when: '2026-11-30', files, note: 'cut off' })).toContain('cut off');
    expect(call({ verdict: 'looks_right', who: 'a person', when: '2026-11-30', files })).toBe('held');
  });
});
