import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BODY_MAX, CommentForge, GATE_LOGIN } from './forge.ts';
import { AC1, AC4, AC7, changeWith, commitOf, homeNamed, noticesOf, removeTemps } from './helpers.ts';
import { commentBody, postComment } from './subject.ts';

const SHOP = 'acme/shop';
const PULL = 7;
const TOKEN = 'gate-token-49';
let forge: CommentForge;
beforeAll(async () => { forge = await CommentForge.start(); });
afterAll(async () => { await forge.close(); removeTemps(); });
afterEach(() => { forge.comments.splice(0); forge.calls.splice(0); });
const asBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

describe(`${AC1} Re-running updates the existing comment instead of adding a new one`, () => {
  it(`${AC1} two commits' runs on one PR leave one comment of the gate's, edited in place to the second commit, with people's comments untouched`, async () => {
    forge.repo(SHOP, { private: true });
    for (let i = 0; i < 120; i++) forge.seedComment(SHOP, PULL, 'dev-x', `review note ${i}`);
    const home = homeNamed();
    const first = changeWith({ home, commit: commitOf('first'), verdict: 'FAIL' }).change;
    const second = changeWith({ home, commit: commitOf('second'), verdict: 'PASS' }).change;
    const settings = { delivery: { [SHOP]: 'on' as const } };
    await postComment({ api: forge.url, token: TOKEN, repo: SHOP, pull: PULL, change: first, settings });
    const after = forge.commentsOn(SHOP, PULL).filter((c) => c.login === GATE_LOGIN);
    expect(after.map((c) => c.body.includes(first.commit.slice(0, 7))), 'one comment of the gate\'s after the first run, naming its commit').toEqual([true]);
    await postComment({ api: forge.url, token: TOKEN, repo: SHOP, pull: PULL, change: second, settings });
    const gate = forge.commentsOn(SHOP, PULL).filter((c) => c.login === GATE_LOGIN);
    expect(gate.map((c) => c.id), 'the same comment after the second run').toEqual([after[0]!.id]);
    expect(gate[0]!.body, 'the comment shows the second run\'s verdict and commit').toContain(second.commit.slice(0, 7));
    expect(gate[0]!.body).toContain('PASS');
    expect(forge.writes().map((c) => `${c.method} ${c.path.replace(/\d{4,}/, '<id>')}`), 'one POST, then one PATCH').toEqual([`POST /repos/${SHOP}/issues/${PULL}/comments`, `PATCH /repos/${SHOP}/issues/comments/<id>`]);
    expect(forge.commentsOn(SHOP, PULL).filter((c) => c.login !== GATE_LOGIN).every((c, i) => c.body === `review note ${i}`), 'people\'s comments as they were').toBe(true);
  });
});

describe(`${AC4} A public repo never receives local screenshots unless it opted in`, () => {
  it.each([['no screenshot rule', {}], ['its screenshot rule off', { screenshots: { [SHOP]: 'off' as const } }]])(`${AC4} a public repo with %s gets the comment, and no write to it carries a screenshot's or a log's bytes`, async (_, rule) => {
    forge.repo(SHOP, { private: false });
    const home = homeNamed();
    const { change, screenshots, logText } = changeWith({ home, commit: commitOf('public'), verdict: 'FAIL' });
    await postComment({ api: forge.url, token: TOKEN, repo: SHOP, pull: PULL, change, settings: { delivery: { [SHOP]: 'on' }, ...rule } });
    expect(forge.commentsOn(SHOP, PULL).length, 'the comment was posted').toBe(1);
    const sent = forge.writes().map((c) => c.body).join('\n');
    const leaks = [
      ...screenshots.flatMap((png, i) => [Buffer.from(png).toString('latin1').slice(0, 64), asBase64(png).slice(0, 64), asBase64(png).slice(0, 64).replace(/\+/g, '-').replace(/\//g, '_')].filter((form) => sent.includes(form)).map(() => `screenshot ${i + 1}`)),
      ...(sent.includes(logText.trim()) || sent.includes(asBase64(Buffer.from(logText)).slice(0, 40)) ? ['the stack log'] : []),
      ...(/data:image\//.test(sent) ? ['a data: image'] : []),
    ];
    expect([...new Set(leaks)], 'what left the machine for a public repo that didn\'t opt in').toEqual([]);
  });
});

describe(`${AC7} Text the comment quotes from a run is shown as code, and a comment past GitHub's size limit is cut to fit, naming what it left out`, () => {
  const page = ['Thanks @maintainer, this closes #12', 'Docs at https://evil.example/steal and www.evil.example', 'a ` tick then @maintainer and #12'];
  const message = 'expected total 90, got 100 (ask @maintainer, see #12)';
  const quoted = { logins: ['maintainer'], issues: [12], hosts: ['evil.example'] };

  it(`${AC7} a run whose page shows @maintainer and #12 posts a comment that mentions no one, links no issue and renders no link, with the quoted text still in it`, async () => {
    forge.repo(SHOP, { private: true });
    const home = homeNamed();
    const { change } = changeWith({ home, commit: commitOf('quoted'), verdict: 'FAIL', message, pageText: page });
    expect(noticesOf(commentBody(change), quoted), 'what the built comment would notify or link').toEqual([]);
    await postComment({ api: forge.url, token: TOKEN, repo: SHOP, pull: PULL, change, settings: { delivery: { [SHOP]: 'on' } } });
    const posted = forge.commentsOn(SHOP, PULL).map((c) => c.body);
    expect(posted.length, 'one comment posted').toBe(1);
    expect(noticesOf(posted[0]!, quoted), 'what the posted comment notifies or links').toEqual([]);
    for (const quoted of ['@maintainer', '#12', 'evil.example/steal', 'expected total 90, got 100']) expect(posted[0], `the comment still quotes ${quoted}`).toContain(quoted);
  });

  it(`${AC7} a comment past ${BODY_MAX} characters is cut to fit, names how many items it left out and that deep report holds them, and GitHub takes it`, async () => {
    forge.repo(SHOP, { private: true });
    const home = homeNamed();
    const { change } = changeWith({ home, commit: commitOf('long'), verdict: 'FAIL' });
    change.openItems = Array.from({ length: 1500 }, (_, i) => `open item ${String(i).padStart(4, '0')}: ${'the discount is not applied to the cart total '.repeat(2)}`);
    const body = commentBody(change);
    expect(body.length, 'the comment fits GitHub\'s limit').toBeLessThanOrEqual(BODY_MAX);
    const shown = change.openItems.filter((item) => body.includes(item.slice(0, 15))).length;
    const left = change.openItems.length - shown;
    expect(left, 'some items were left out').toBeGreaterThan(0);
    expect(body, `the comment names the ${left} items it left out`).toMatch(new RegExp(`(?<![\\d,])${left}(?![\\d,])`));
    expect(body, 'the comment says deep report holds them').toMatch(/deep report/);
    await postComment({ api: forge.url, token: TOKEN, repo: SHOP, pull: PULL, change, settings: { delivery: { [SHOP]: 'on' } } });
    expect(forge.writes().map((c) => c.status), 'GitHub took the comment').toEqual([201]);
  });
});
