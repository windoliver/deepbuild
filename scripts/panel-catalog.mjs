#!/usr/bin/env node
// The panel catalog's lint check (#1425): a panel imports only @deepbuild/panel, so the extension guide and its samples
// never name the toolkit (no `gpui-` string in any of their files), every name the panel guest's prelude exports is on the
// catalog or on its not_offered list (so a guest change can't add one unnoticed), every name the catalog offers is one
// the prelude exports (#4375), and each not_offered entry says why.
// One `PASS panel-catalog` line, or one `FAIL panel-catalog: <finding>` line per finding and exit 1.
//   node scripts/panel-catalog.mjs
// DEEP_PANEL_CATALOG names another copy of the catalog.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = process.env.DEEP_PANEL_CATALOG || join(ROOT, 'crates/deep-app/panel-catalog.json');
const GUIDE = ['docs/extension-guide.md', 'docs/extension-guide'];
const fails = [];

// The guide and its samples, as the checkout holds them: tracked, or untracked and not ignored.
const guide = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...GUIDE], { cwd: ROOT, encoding: 'utf8' })
  .split('\0').filter((file) => file && existsSync(join(ROOT, file)));
for (const file of [...new Set(guide)].sort()) {
  readFileSync(join(ROOT, file), 'utf8').split('\n').forEach((line, at) => {
    if (line.includes('gpui-')) fails.push(`${file}:${at + 1} names the toolkit ("gpui-"); a panel and the guide name only @deepbuild/panel`);
  });
}

const PRELUDE = join(ROOT, 'crates/deep-panel-runtime/guest/prelude.js');

const catalog = JSON.parse(readFileSync(CATALOG, 'utf8'));
const listed = new Set([...(catalog.components ?? []), ...(catalog.not_offered ?? [])].map((entry) => entry.name));
const core = new Set((catalog.core ?? []).map((entry) => entry.name));
const DATA = ['needs_you', 'sessions', 'quotes', 'rebuild_count', 'fold'];
const exported = new Set([...readFileSync(PRELUDE, 'utf8').matchAll(/^export (?:const|class|function) (\w+)/gm)].map((m) => m[1]));
for (const name of [...exported].sort()) {
  if (!listed.has(name) && !core.has(name) && !DATA.includes(name)) fails.push(`${name}: the panel guest exports it, and it is on neither the catalog nor its not_offered list in crates/deep-app/panel-catalog.json`);
}
for (const entry of [...(catalog.core ?? []), ...(catalog.components ?? [])]) {
  if (!exported.has(entry.name)) fails.push(`${entry.name}: the catalog offers it, and the panel guest (crates/deep-panel-runtime/guest/prelude.js) doesn't export it`);
}

for (const entry of catalog.not_offered ?? []) {
  if (typeof entry.reason !== 'string' || !entry.reason.trim()) fails.push(`${entry.name}: its not_offered entry gives no reason`);
}
const offered = new Set((catalog.components ?? []).map((entry) => entry.name));
for (const entry of catalog.components ?? []) {
  if (!entry.props || typeof entry.props !== 'object' || typeof entry.example !== 'string' || !entry.example.trim()) fails.push(`${entry.name}: its catalog entry needs its props and an example`);
}
for (const entry of catalog.not_offered ?? []) {
  if (offered.has(entry.name)) fails.push(`${entry.name}: it is both on the catalog and not offered`);
}

for (const fail of fails) console.log(`FAIL panel-catalog: ${fail}\n  Fix: name the toolkit nowhere in the guide, put the component on the catalog or on not_offered with its reason, and offer only what the guest exports`);
if (fails.length) process.exit(1);
console.log(`PASS panel-catalog: the guide names no toolkit, the ${exported.size} names the panel guest exports are each on the catalog or its data, and each name offered is exported`);
