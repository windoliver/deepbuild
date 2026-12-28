import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const APP = join(ROOT, 'target', 'debug', 'deep-app');
const PANELS = join(ROOT, 'crates', 'deep-app', 'panels');
const SYMBOLS = [...new Set(JSON.parse(readFileSync(join(ROOT, 'crates', 'deep-app', 'fixtures', 'quotes.json'), 'utf8')).quotes.map((quote) => quote.symbol))];
const FLAGS = ['--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', '0,0,1512,982', '--updates', '1'];

const texts = (node) => (typeof node === 'string' ? [node] : [...(node?.text ? [node.text] : []), ...(node?.children ?? []).flatMap(texts)]);

function checked(panel) {
  if (!existsSync(APP)) throw Error(`BLOCKED: no ${APP}; build it with scripts/lease cargo build --locked -p deep-app --features deep-app/panel-check,deep-app/spike (README: How to run)`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-337-r4375-'));
  try {
    const out = join(dir, 'report.json');
    const run = spawnSync(APP, ['panel-check', '--panel', panel, ...FLAGS, '--out', out], { cwd: ROOT, encoding: 'utf8', timeout: 300_000 });
    const report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;
    return { status: run.status, stderr: run.stderr, report, shown: (report?.trees ?? []).flatMap(texts).join('\n') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const agent of ['claude-code', 'codex']) {
  test(`#337.05b344ec ${agent}'s JavaScript stocks panel loads in the app's own process and passes the headless check, drawing every recorded symbol`, () => {
    const { status, stderr, report, shown } = checked(join(PANELS, agent));
    assert.deepEqual([status, report?.result, report?.hostPid ?? null], [0, 'pass', null], `deep-app panel-check on ${agent}: ${stderr.slice(-600)}`);
    assert.deepEqual(SYMBOLS.filter((symbol) => !shown.includes(symbol)), [], `${agent}'s tree draws each symbol of crates/deep-app/fixtures/quotes.json`);
    assert.match(shown, new RegExp(`Selected: ${SYMBOLS[0]}`), `${agent}'s tree selects the recording's first symbol`);
  });
}

test('#337.05b344ec planted: a copy of the codex panel that drops the last recorded symbol is caught by the same reading, naming the symbol', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-337-r4375-planted-'));
  try {
    cpSync(join(PANELS, 'codex'), dir, { recursive: true });
    const main = join(dir, 'main.js');
    const dropped = SYMBOLS.at(-1);
    writeFileSync(main, readFileSync(main, 'utf8').replaceAll('this.recording.symbols', `this.recording.symbols.filter((stock) => stock.symbol !== ${JSON.stringify(dropped)})`));
    const { status, stderr, shown } = checked(dir);
    assert.equal(status, 0, `deep-app panel-check on the planted copy: ${stderr.slice(-600)}`);
    assert.deepEqual(SYMBOLS.filter((symbol) => !shown.includes(symbol)), [dropped]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
