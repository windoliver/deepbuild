// The AGENTS.md rules a machine can check, run by the lint lane. It reads the working tree and
// git's index and writes only the player's sets, which git ignores. Each check prints one line; FAIL, INVALID and BLOCKED fail the run.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const config = 'scripts/repo-rules.json';
const lockfiles = new Set(['package-lock.json', 'Cargo.lock']);
const npmSections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides'];
const fixes = {
  workflows: 'Remove it; checks run locally through scripts/preflight, never on push or pull request.',
  hooks: "Install hooks and plugins at user level only, never in a repo's settings.",
  secret: `Remove or redact it (use ~/ or <name>); for a deliberate fixture, add an allowedFindings entry to ${config}.`,
  stale: `Remove the allowedFindings entry, or correct its path, kind or sha256.`,
  dep: `Remove it, or add it to ${config} with why the task needs it.`,
  config: `Repair ${config}: each dependency needs its spec and why, each allowedFindings entry its path, kind, sha256 and why, and licenses its allow and dev_allow lists of names and its exceptions rows of package, version, license and why.`,
  license: `Drop the dependency that pulls it in, or give it a licenses.exceptions row in ${config} naming the package, this version, its license and why; a license on dev_allow passes alone only where nothing but a dev-dependency, or npm's dev mark, reaches the package. Remove a stale row.`,
  locks: 'Run cargo fetch --locked and npm ci once with the network, so every locked crate and installed package can be read offline.',
  flags: 'Remove the call: Node takes a V8 flag only when the process launches, so whoever launches Node passes it, as `deep hub start` passes --expose-gc.',
  link: 'Make a symbolic link to it (symlinkSync), as the other suites do: a hard link gives the machine\'s own node a second name, and another session\'s sandboxed check can fail to start node while it exists.',
  read: 'Make the file readable, or remove it.',
  git: 'Install git and run this from a git checkout.',
  cargo: 'Install Rust with Cargo, which preflight already needs.',
  empty: 'Run this from a checkout whose files git lists.',
  sets: 'Fetch the bytes a BLOCKED line names, remove a file a FAIL line names, or build the web player again with node scripts/player-wasm.mjs and push the refs/player/<set> it prints.',
  shaders: 'Build the web player again with node scripts/player-wasm.mjs and commit crates/deep-player/web/dist.',
  card: 'Give the folder a README.md with the headings What it is for, Where new code goes, What it may import and Deviations.',
  deviation: 'Correct the deviation to the file it is about, or remove it if the file is gone.',
  body: "Put <file>.statement.json beside it: drawn, with the script that drew it, or agreed, with a maintainer's signed agreement (scripts/body-fixtures.mjs).",
  leftover: "Remove it: a merge or patch tool's leftover, which nothing reads. Only a vendored crate's own files under vendor/ keep one.",
  security: 'Keep SECURITY.md linking this repository\'s private report form, keep that link in .github/ISSUE_TEMPLATE/config.yml\'s contact_links with a name and an about, each key on one line, and keep the one line ending <!-- security rule --> the same in CONTRIBUTING.md and SECURITY.md, editing both together.',
  single: 'Bring the dependency that pulls in the second version to the version the rest of the lock holds (cargo tree -i <name>@<version> names it), then run cargo update -p <name>@<version>.',
};
const cardHeadings = 'What it is for|Where new code goes|What it may import|Deviations'.split('|');
// Each pattern's match is the reported value; a home path's placeholders and shared folders don't match.
const kinds = [
  ['home path', /(?<![\w.-])(?:\/Users\/(?!Shared\/)|\/home\/)[\w.-]+\/|(?<![\w.-])[A-Za-z]:(\\{1,2})Users\1(?!Public\1)[\w.-]+\1/g],
  ['private key', /-----BEGIN[A-Z0-9 ]* PRIVATE KEY(?: BLOCK)?-----/g],
  ['GitHub token', /gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{22,}/g],
  ['API key', /(?<![\w-])sk-[\w-]{20,}/g],
  ['AWS access key', /A(?:KI|SI)A[A-Z0-9]{16}/g],
];
const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
const article = (kind) => (/^[AEIOU]/.test(kind) ? 'an' : 'a');
const results = [];
const report = (state, check, message, fix) => results.push({ state, line: `${state} ${check}: ${message}`, fix });
const toPosix = (path) => path.split(sep).join(posix.sep);
const spawnError = (error) => `spawn ${error.path} ${error.code}`;
const git = (...args) => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } });
  if (result.error) throw Error(`git ${args[0]} could not run (${spawnError(result.error)})`);
  if (result.status !== 0) throw Error(`git ${args[0]} exited ${result.status}: ${result.stderr.trim().split('\n')[0]}`);
  return result.stdout;
};

// git's own binary test: a NUL in the first 8,000 bytes. Reads no more of a binary file.
function readText(path) {
  const descriptor = openSync(join(root, path), 'r');
  try {
    const head = Buffer.alloc(8000);
    const length = readSync(descriptor, head, 0, head.length, null);
    if (head.subarray(0, length).includes(0)) return null;
    return Buffer.concat([head.subarray(0, length), readFileSync(descriptor)]).toString('utf8');
  } finally {
    closeSync(descriptor);
  }
}

function checkWorkflows() {
  const entries = existsSync(join(root, '.github/workflows')) ? readdirSync(join(root, '.github/workflows')).sort() : [];
  for (const entry of entries) report('FAIL', 'workflows', `.github/workflows/${entry}`, fixes.workflows);
  if (!entries.length) report('PASS', 'workflows', '.github/workflows/ has no entries');
}

// Walks the whole tree, ignored files included, because agents read settings git ignores.
function checkAgentHooks() {
  const before = results.length;
  const walk = (directory) => {
    for (const entry of readdirSync(join(root, directory), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = directory ? `${directory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!['.git', 'node_modules', 'target'].includes(entry.name)) walk(path);
      } else if (path.split('/').includes('.codex')) report('FAIL', 'agent-hooks', `${path} is Codex config in the repo`, fixes.hooks);
      else if (posix.basename(directory) === '.claude' && /^settings.*\.json$/.test(entry.name)) {
        let settings;
        try {
          settings = JSON.parse(readFileSync(join(root, path), 'utf8'));
        } catch (error) {
          if (error.code) report('BLOCKED', 'agent-hooks', `${path} cannot be read (${error.code})`, fixes.read);
          else report('INVALID', 'agent-hooks', `${path}: ${error.message}`, fixes.hooks);
          continue;
        }
        if (settings && Object.hasOwn(settings, 'hooks')) report('FAIL', 'agent-hooks', `${path} has a hooks key`, fixes.hooks);
        if (settings && Object.hasOwn(settings, 'enabledPlugins')) report('FAIL', 'agent-hooks', `${path} enables plugins`, fixes.hooks);
        if (settings?.disableAllHooks === true) report('FAIL', 'agent-hooks', `${path} switches hooks off`, fixes.hooks);
      }
    }
  };
  walk('');
  if (results.length === before) report('PASS', 'agent-hooks', 'no hooks, plugins or hook switch-off in .claude settings, no .codex/ folder');
}

function checkSecrets(files, allowed) {
  const counts = { scanned: 0, lockfiles: 0, binary: 0, allowed: 0 };
  const before = results.length;
  const used = new Set();
  for (const path of files) {
    if (lockfiles.has(posix.basename(path))) {
      counts.lockfiles++;
      continue;
    }
    let text;
    try {
      if (!lstatSync(join(root, path)).isFile()) continue;
      text = readText(path);
    } catch (error) {
      // A tracked file deleted from the working tree is skipped.
      if (error.code !== 'ENOENT') report('BLOCKED', 'secrets', `${path} cannot be read (${error.code ?? error.message})`, fixes.read);
      continue;
    }
    if (text === null) {
      counts.binary++;
      continue;
    }
    counts.scanned++;
    text.split('\n').forEach((line, index) => {
      const matches = kinds.flatMap(([kind, pattern]) => [...line.matchAll(pattern)].map((match) => [kind, match]));
      for (const [kind, match] of matches.sort(([, a], [, b]) => a.index - b.index)) {
        const sha256 = createHash('sha256').update(match[0]).digest('hex');
        const entry = allowed.findIndex((allow) => allow.path === path && allow.kind === kind && allow.sha256 === sha256);
        if (entry >= 0) {
          used.add(entry);
          counts.allowed++;
        } else report('FAIL', 'secrets', `${path}:${index + 1}:${match.index + 1}: ${kind}`, fixes.secret);
      }
    });
  }
  allowed.forEach((allow, index) => {
    if (!used.has(index)) report('FAIL', 'secrets', `${config} allows ${article(allow.kind)} ${allow.kind} in ${allow.path} that isn't there`, fixes.stale);
  });
  if (!counts.scanned) report('INVALID', 'secrets', `${counts.scanned} files scanned`, fixes.empty);
  else if (results.length === before)
    report('PASS', 'secrets', `${plural(counts.scanned, 'file')} scanned, ${plural(counts.lockfiles, 'lockfile')} and ${plural(counts.binary, 'binary file')} skipped, ${counts.allowed} allowed`);
}

// A Cargo dependency's spec: its version requirement, then where it comes from when that isn't crates.io.
function cargoSpec(dependency, manifest) {
  return [
    dependency.req,
    dependency.rename && `package=${dependency.name}`,
    dependency.path && `path=${toPosix(relative(dirname(join(root, manifest)), dependency.path)) || '.'}`,
    dependency.source?.startsWith('git+') && dependency.source,
    dependency.registry && `registry=${dependency.registry}`,
  ].filter(Boolean).join(' ');
}

function checkDeps(files, listed) {
  // A planted twin under tests/acceptance/ copies our own packages at a base (#3139); its manifests add no dependency.
  files = files.filter((path) => !/^tests\/acceptance\/(?:[^/]+\/)*twins\//.test(path));
  const before = results.length;
  const declared = new Map(), read = new Set(), unread = new Set();
  let packageFiles = 0, crates = 0, cargoBlocked = false;
  for (const manifest of files.filter((path) => posix.basename(path) === 'package.json')) {
    let json;
    try {
      json = JSON.parse(readFileSync(join(root, manifest), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      unread.add(manifest);
      if (error.code) report('BLOCKED', 'deps', `${manifest} cannot be read (${error.code})`, fixes.read);
      else report('INVALID', 'deps', `${manifest}: ${error.message}`, fixes.dep);
      continue;
    }
    packageFiles++;
    read.add(manifest);
    for (const section of npmSections)
      for (const [name, spec] of Object.entries(json[section] ?? {})) declared.set(JSON.stringify([manifest, section, name]), typeof spec === 'string' ? spec : JSON.stringify(spec));
  }
  // Workspace roots come first, so a member that one run already read isn't read again. A manifest
  // under vendor/ is an upstream crate's own, copied whole to carry a patch (#390: gpui-pre); its
  // dependencies are upstream's, not this repo's, so the rule names the copy and reads nothing from it.
  const vendored = files.filter((path) => posix.basename(path) === 'Cargo.toml' && path.startsWith('vendor/') && path.split('/').length === 3);
  for (const manifest of vendored) report('NOTE', 'deps', `${manifest} is a vendored upstream crate; its dependencies are upstream's`);
  const cargoManifests = files.filter((path) => posix.basename(path) === 'Cargo.toml' && !path.startsWith('vendor/') && existsSync(join(root, path))).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  for (const manifest of cargoManifests) {
    if (read.has(manifest)) continue;
    if (cargoBlocked) {
      unread.add(manifest);
      continue;
    }
    const result = spawnSync('cargo', ['metadata', '--no-deps', '--format-version', '1', '--offline', '--manifest-path', join(root, manifest)], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (result.error || result.status !== 0) {
      unread.add(manifest);
      if (result.error) {
        cargoBlocked = true;
        report('BLOCKED', 'deps', `cargo metadata could not run (${spawnError(result.error)})`, fixes.cargo);
      } else report('INVALID', 'deps', `cargo metadata could not read ${manifest}: ${result.stderr.trim().split('\n').at(-1)}`, fixes.dep);
      continue;
    }
    read.add(manifest);
    for (const pkg of JSON.parse(result.stdout).packages) {
      const path = toPosix(relative(root, realpathSync(pkg.manifest_path)));
      if (path.startsWith('..')) continue;
      crates++;
      read.add(path);
      for (const dependency of pkg.dependencies) {
        const section = `${dependency.target ? `target.'${dependency.target}'.` : ''}${dependency.kind ? `${dependency.kind}-` : ''}dependencies`;
        declared.set(JSON.stringify([path, section, dependency.rename ?? dependency.name]), cargoSpec(dependency, path));
      }
    }
  }
  // A Lean toolchain pin and a Lake package's requires are dependencies too (#684): the pin by its release, each
  // require by everything its entry says.
  for (const manifest of files.filter((path) => ['lean-toolchain', 'lakefile.toml', 'lakefile.lean'].includes(posix.basename(path)))) {
    let text;
    try {
      text = readFileSync(join(root, manifest), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      unread.add(manifest);
      report('BLOCKED', 'deps', `${manifest} cannot be read (${error.code})`, fixes.read);
      continue;
    }
    read.add(manifest);
    if (posix.basename(manifest) === 'lean-toolchain') {
      const pin = text.split('\n')[0].trim(), at = pin.lastIndexOf(':');
      declared.set(JSON.stringify([manifest, 'toolchain', at < 0 ? pin : pin.slice(0, at)]), at < 0 ? '' : pin.slice(at + 1));
    } else if (manifest.endsWith('.toml')) {
      for (const block of text.split(/^\[\[require\]\]\s*$/m).slice(1)) {
        const entry = block.split(/^\[/m)[0].trim().split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
        const name = entry.find((line) => /^name\s*=/.test(line))?.replace(/^name\s*=\s*/, '').replace(/"/g, '') ?? '(unnamed)';
        declared.set(JSON.stringify([manifest, 'require', name]), entry.filter((line) => !/^name\s*=/.test(line)).join(' '));
      }
    } else {
      for (const m of text.matchAll(/^require\s+"?([^\s"]+)"?(.*)$/gm)) declared.set(JSON.stringify([manifest, 'require', m[1]]), m[2].trim());
    }
  }
  // A vendored crate's note is no finding.
  const quiet = () => results.slice(before).every((result) => result.state === 'NOTE');
  if (!packageFiles && !crates && quiet()) return report('INVALID', 'deps', 'no package.json or Cargo.toml was read', 'Run this from the repository root.');
  const allowed = new Map();
  for (const [manifest, sections] of Object.entries(listed))
    for (const [section, names] of Object.entries(sections))
      for (const [name, { spec }] of Object.entries(names)) allowed.set(JSON.stringify([manifest, section, name]), spec);
  for (const [key, spec] of declared) {
    const [manifest, section, name] = JSON.parse(key);
    if (!allowed.has(key)) report('FAIL', 'deps', `${manifest} ${section} ${name} ${spec} is not in ${config}`, fixes.dep);
    else if (allowed.get(key) !== spec) report('FAIL', 'deps', `${manifest} ${section} ${name} is ${spec}; ${config} allows ${allowed.get(key)}`, fixes.dep);
  }
  for (const [key] of allowed) {
    const [manifest, section, name] = JSON.parse(key);
    if (!declared.has(key) && !unread.has(manifest)) report('FAIL', 'deps', `${config} lists ${manifest} ${section} ${name}, which ${manifest} doesn't declare`, fixes.dep);
  }
  if (quiet()) {
    report('PASS', 'deps', `${plural(packageFiles, 'package.json file')} and ${plural(crates, 'crate')} match ${config}`);
  }
}

// Each folder under packages/ and crates/ that git lists a file in has a README.md card with the four
// headings, and each deviation names a file its folder still has (#879). Which imports a package
// declares is the deps rule's, never the card's.
function checkCards(files) {
  const before = results.length;
  const counts = { packages: 0, crates: 0, deviations: 0 };
  const folders = [...new Set(files.filter((path) => /^(packages|crates)\/[^/]+\//.test(path)).map((path) => path.split('/').slice(0, 2).join('/')))].sort();
  for (const folder of folders) {
    counts[folder.split('/')[0]]++;
    const card = `${folder}/README.md`;
    let text;
    try {
      text = readFileSync(join(root, card), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') report('FAIL', 'cards', `${folder} has no README.md card`, fixes.card);
      else report('BLOCKED', 'cards', `${card} cannot be read (${error.code})`, fixes.read);
      continue;
    }
    const lines = text.split('\n');
    const headings = new Map();
    let fenced = false;
    lines.forEach((line, index) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      const heading = !fenced && line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
      if (heading) headings.set(heading[1].toLowerCase(), index);
    });
    for (const name of cardHeadings) if (!headings.has(name.toLowerCase())) report('FAIL', 'cards', `${card} has no "${name}" heading`, fixes.card);
    const start = headings.get('deviations');
    if (start === undefined) continue;
    for (let index = start + 1; index < lines.length && !/^#{1,6}\s/.test(lines[index]); index++) {
      const path = lines[index].match(/^\s*(?:[-*+]|\d+[.)])\s+`([^`]+)`/)?.[1];
      if (!path) continue;
      counts.deviations++;
      const inside = posix.normalize(path);
      if (inside.startsWith('../') || inside.startsWith('/') || !existsSync(join(root, folder, inside)))
        report('FAIL', 'cards', `${card}:${index + 1}: a deviation names ${path}, which ${folder} doesn't have`, fixes.deviation);
    }
  }
  if (results.length === before)
    report('PASS', 'cards', `${plural(counts.packages, 'package')} and ${plural(counts.crates, 'crate')} have cards with the four headings; ${plural(counts.deviations, 'deviation')}, each naming a file that exists`);
}

// #2327: a security report has a private route. SECURITY.md names this repository's private report form, the
// issue chooser links it, and CONTRIBUTING.md and SECURITY.md state the rule in the same words.
const securityRoute = 'https://github.com/windoliver/deepbuild/security/advisories/new';
const securityFiles = { security: 'SECURITY.md', contributing: 'CONTRIBUTING.md', chooser: '.github/ISSUE_TEMPLATE/config.yml' };
const ruleMark = '<!-- security rule -->';
// It is strict on purpose: it accepts the plain forms these files use and fails anything else, never the reverse.
function checkSecurity(files) {
  const before = results.length;
  const listed = new Set(files);
  const text = {};
  for (const [key, path] of Object.entries(securityFiles)) {
    if (!listed.has(path)) {
      report('FAIL', 'security', `${path} is missing`, fixes.security);
      continue;
    }
    try {
      text[key] = readFileSync(join(root, path), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
    } catch (error) {
      report(error.code === 'ENOENT' ? 'FAIL' : 'BLOCKED', 'security', error.code === 'ENOENT' ? `${path} is missing` : `${path} cannot be read (${error.code})`, error.code === 'ENOENT' ? fixes.security : fixes.read);
    }
  }
  // The forge shows .github/SECURITY.md before the root's.
  if (listed.has('.github/SECURITY.md')) report('FAIL', 'security', `.github/SECURITY.md would be shown in place of ${securityFiles.security}`, fixes.security);
  // The route counts only as a bare <address> or an inline link's (address), outside HTML comments, fenced code, HTML
  // anchors, link text and reference definitions, and not inside a longer address; a bare one may end a sentence.
  const shown = (text.security ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1/gm, ' ').replace(/<a\b[\s\S]*?<\/a>/gi, ' ').replace(/^\s*\[[^\]]*\]:.*$/gm, ' ').replace(/\[[^\]]*\]/g, ' ');
  if (text.security !== undefined && !RegExp(`(?<=(?:^|[\\s(])<?)${securityRoute.replace(/[.?/]/g, '\\$&')}(?=$|[\\s>)]|[.,;:!?](?:\\s|$))`, 'm').test(shown))
    report('FAIL', 'security', `${securityFiles.security} names no route: it doesn't link this repository's private report form, ${securityRoute}`, fixes.security);
  if (text.chooser !== undefined) {
    // The chooser reads the whole file or nothing, so every line is judged. It holds top-level `key: value` lines and
    // one block-style contact_links list: `- ` items at one indent, holding only name, url and about, one per line,
    // all at one column, indented with spaces. A quoted value is whole, with only a comment after it: a single-quoted
    // one doubles each ' inside, a double-quoted one escapes each ". A plain value ends at a comment, and can't start
    // with a quote or another indicator, be a null, or hold ": ", which YAML reads as a mapping. Any other line, or a
    // second document, and the file shows no link.
    const scalar = (raw) => {
      const single = raw.match(/^'((?:[^']|'')*)'(?:\s+#.*)?$/), double = raw.match(/^"((?:[^"\\]|\\.)*)"(?:\s+#.*)?$/);
      if (single) return single[1].replace(/''/g, "'");
      if (double) return double[1];
      const value = raw.replace(/(?:^|\s+)#.*$/, '');
      return /^['"!&*|>@`%{[]|^(?:~|null|Null|NULL)$/.test(value) || /:(?:\s|$)/.test(value) ? null : value;
    };
    const items = [];
    let broken = false, list = 'before', indent = null, column = null;
    text.chooser.split('\n').filter((line) => line.trim() && !/^\s*#/.test(line)).forEach((line, index) => {
      if (index === 0 && /^---\s*$/.test(line)) return;
      if (/^\S/.test(line) && !/^-\s/.test(line)) {
        const top = line.match(/^([A-Za-z_][\w-]*):(?:\s+(.*?))?\s*$/);
        if (top?.[1] === 'contact_links' && list === 'before' && scalar(top[2] ?? '') === '') list = 'in';
        else if (!top || top[1] === 'contact_links' || scalar(top[2] ?? '') === null) broken = true;
        else if (list === 'in') list = 'after';
        return;
      }
      const dash = line.match(/^( *)- +/);
      const field = line.match(/^( *)(?:- +)?(name|url|about):(?:\s+(.*?))?\s*$/);
      const value = field && scalar(field[3] ?? '');
      if (dash) items.push({});
      if (list !== 'in' || !items.length || !field || value === null || (dash && (indent ??= dash[1].length) !== dash[1].length) || (column ??= (dash?.[0] ?? field[1]).length) !== (dash?.[0] ?? field[1]).length) broken = true;
      else items.at(-1)[field[2]] = value;
    });
    if (broken || !items.some((item) => item.url === securityRoute && item.name && item.about))
      report('FAIL', 'security', `${securityFiles.chooser} has no contact link to ${securityRoute} with a name and an about`, fixes.security);
  }
  // The rule is the one line in each file that ends with the mark, read without its list mark. It is a paragraph of
  // its own, outside any HTML comment, so nothing on the page joins it or hides it.
  const rule = (key) => {
    const lines = (text[key] ?? '').split('\n');
    const at = lines.flatMap((line, index) => (line.trimEnd().endsWith(ruleMark) ? [index] : []));
    if (at.length !== 1) {
      report('FAIL', 'security', `${securityFiles[key]} has ${at.length} lines ending ${ruleMark}; it states the rule in one`, fixes.security);
      return null;
    }
    const [index] = at;
    const words = lines[index].trimEnd().slice(0, -ruleMark.length).replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim();
    // Its neighbours are blank lines, headings, or, for a list item, other items, so no text runs into it.
    const item = (line) => /^\s*(?:[-*+]|\d+[.)])\s/.test(line);
    const apart = (line) => line === undefined || !line.trim() || /^\s{0,3}#{1,6}(?:\s|$)/.test(line) || (item(lines[index]) && item(line));
    const alone = apart(lines[index - 1]) && apart(lines[index + 1]);
    const hidden = lines.slice(0, index).join('\n').replace(/<!--[\s\S]*?-->/g, '').includes('<!--') || lines[index].slice(0, -ruleMark.length).includes('<!--');
    if (!words || !alone || hidden) {
      report('FAIL', 'security', `${securityFiles[key]}'s line ending ${ruleMark} ${!words ? 'states no rule' : hidden ? 'is inside an HTML comment' : 'is not a paragraph of its own'}`, fixes.security);
      return null;
    }
    return words;
  };
  if (text.security !== undefined && text.contributing !== undefined) {
    const [security, contributing] = [rule('security'), rule('contributing')];
    if (security !== null && contributing !== null && security !== contributing)
      report('FAIL', 'security', `${securityFiles.contributing} and ${securityFiles.security} state the rule in different words`, fixes.security);
  }
  if (results.length === before)
    report('PASS', 'security', `${securityFiles.security} names the private report form, ${securityFiles.chooser} links it, and ${securityFiles.contributing} and ${securityFiles.security} state the rule in the same words`);
}

function checkFlags(files) {
  const before = results.length;
  for (const path of files) {
    if (!path.startsWith('packages/') || !/\.[cm]?[jt]sx?$/.test(path)) continue;
    let text;
    try {
      text = readText(path);
    } catch (error) {
      if (error.code !== 'ENOENT') report('BLOCKED', 'v8-flags', `${path} cannot be read (${error.code ?? error.message})`, fixes.read);
      continue;
    }
    if (!text?.includes('setFlagsFromString')) continue;
    text.split('\n').forEach((line, index) => {
      if (line.includes('setFlagsFromString') && !/^\s*(\/\/|\/?\*)/.test(line)) report('FAIL', 'v8-flags', `${path}:${index + 1}: setFlagsFromString, which sets a V8 flag after the process has started`, fixes.flags);
    });
  }
  if (results.length === before) report('PASS', 'v8-flags', 'no file under packages/ calls setFlagsFromString');
}

function checkNodeLinks(files) {
  const exec = 'process\\.execPath';
  const before = results.length;
  for (const path of files) {
    if (!/\.(?:[cm]?[jt]s|[jt]sx)$/.test(path) || !/(?:^|\/)tests?\/|\.test\.[^/]+$/.test(path)) continue;
    let text;
    try {
      text = readText(path);
    } catch (error) {
      if (error.code !== 'ENOENT') report('BLOCKED', 'node-links', `${path} cannot be read (${error.code ?? error.message})`, fixes.read);
      continue;
    }
    if (!text?.includes('execPath')) continue;
    const names = [exec, ...[...text.matchAll(new RegExp(`(?<![\\w$])(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*${exec}(?![\\w$])`, 'g'))].map(([, name]) => name.replace(/\$/g, '\\$'))];
    const call = new RegExp(`(?<![\\w$])link(?:Sync)?\\s*\\(\\s*(?:${names.join('|')})(?![\\w$])`);
    text.split('\n').forEach((line, index) => {
      if (call.test(line) && !/^\s*(\/\/|\/?\*)/.test(line)) report('FAIL', 'node-links', `${path}:${index + 1}: a hard link to process.execPath, the node this machine runs`, fixes.link);
    });
  }
  if (results.length === before) report('PASS', 'node-links', 'no suite makes a hard link to process.execPath');
}

function checkLeftovers() {
  const leftovers = git('ls-files', '-z', '--cached').split('\0').filter((path) => /\.(?:orig|rej)$/.test(path) && !path.startsWith('vendor/'));
  for (const path of leftovers) report('FAIL', 'leftovers', `${path} is a tracked .orig or .rej file`, fixes.leftover);
  if (!leftovers.length) report('PASS', 'leftovers', 'no tracked .orig or .rej file outside vendor/');
}

// Report only: lines added and removed against the merge base perf uses, never the exit status.
function noteSize() {
  let base;
  try {
    base = git('merge-base', 'HEAD', 'origin/main').trim();
  } catch {
    return report('NOTE', 'size', 'not measured: no origin/main to compare with (git fetch origin main)');
  }
  try {
    let added = 0, removed = 0;
    const counted = (path) => !lockfiles.has(posix.basename(path.replace(/[{}]/g, '').split(' => ').at(-1)));
    for (const row of git('diff', '--numstat', '--no-ext-diff', '--no-textconv', base).split('\n').filter(Boolean)) {
      const [plus, minus, path] = row.split('\t');
      if (plus !== '-' && counted(path)) [added, removed] = [added + Number(plus), removed + Number(minus)];
    }
    for (const path of new Set(git('ls-files', '-z', '--others', '--exclude-standard').split('\0').filter(Boolean))) {
      if (!counted(path) || !lstatSync(join(root, path)).isFile()) continue;
      const text = readText(path);
      if (text) added += text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    }
    const short = git('rev-parse', '--short', base).trim();
    const guideline = added > 400 ? "; over the guideline of about 400, so the PR says why it can't be split" : ' (guideline: about 400)';
    report('NOTE', 'size', `+${added} -${removed} handwritten lines against merge base ${short}, lockfiles and binary files excluded${guideline}`);
  } catch (error) {
    report('NOTE', 'size', `not measured: ${error.message}`);
  }
}

function checkSingleVersions(names) {
  if (!names.length) return;
  const before = results.length;
  let lock;
  try {
    lock = readFileSync(join(root, 'Cargo.lock'), 'utf8');
  } catch (error) {
    return report('BLOCKED', 'single-version', `Cargo.lock cannot be read (${error.code ?? error.message})`, fixes.read);
  }
  const versions = new Map(names.map((name) => [name, []]));
  for (const [, name, version] of lock.matchAll(/^\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"/gm)) versions.get(name)?.push(version);
  for (const [name, held] of versions) if (held.length > 1) report('FAIL', 'single-version', `Cargo.lock holds ${name} at ${held.length} versions (${held.join(', ')}); ${config} singleVersion allows one`, fixes.single);
  if (results.length === before) report('PASS', 'single-version', `Cargo.lock holds at most one version of each of ${names.join(', ')}`);
}

// #2010: the physics build carries no feature or flag that changes its results (scripts/physics-build.mjs).
function checkPhysicsBuild() {
  const run = spawnSync(process.execPath, [join(root, 'scripts', 'physics-build.mjs')], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = `${run.stdout ?? ''}`.split('\n').filter(Boolean);
  if (run.status === 0) report('PASS', 'physics-build', lines.join(' ').replace(/^PASS physics-build: /, ''));
  else for (const l of lines.length ? lines : [`it didn't run: ${run.error?.message ?? run.stderr}`]) {
    if (l.startsWith('BLOCKED physics-build: ')) report('BLOCKED', 'physics-build', l.slice('BLOCKED physics-build: '.length), 'Build the host\'s binary, which the reading never does: cargo build --locked --bin deep-physics.');
    else report('FAIL', 'physics-build', l.replace(/^FAIL /, ''), 'Remove the feature or flag the line names from the physics build: rapier3d stays at 0.36.1 with enhanced-determinism, without simd8 or parallel, built for the target\'s baseline features. Send a math function the line names through the pinned libm at its call (deep_canvas::ops, or simba in a carried crate), or give an exact one its row in scripts/physics-imports.json.');
  }
}

/** The display-text guard (#1456): a session's state never decided by words a person reads. */
function checkDisplayText() {
  const run = spawnSync(process.execPath, [join(root, 'scripts', 'display-text-guard.mjs')], { cwd: root, encoding: 'utf8' });
  const lines = `${run.stdout ?? ''}`.split('\n').filter(Boolean);
  if (run.status === 0) report('PASS', 'display-text', 'no state in status.ts or states.rs is decided by display text');
  else for (const l of lines.length ? lines : [`it didn't run: ${run.error?.message ?? run.stderr}`]) report('FAIL', 'display-text', l.replace(/^FAIL display text: /, ''), 'Read the reading\'s code (readingCode in packages/hub/src/reading-codes.ts) or the code the hub sends, never the words shown.');
}

// #3347: every fixture for a class whose entries are a body's motion, listed with its statement (scripts/body-fixtures.mjs).
function checkBodyFixtures() {
  const run = spawnSync(process.execPath, [join(root, 'scripts', 'body-fixtures.mjs')], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = run.status === 0 ? run.stdout.split('\n').filter(Boolean) : [];
  for (const line of lines) report(line.split(' ', 1)[0], 'body-fixtures', line.slice(line.indexOf(' ') + 1), line.startsWith('PASS ') ? undefined : fixes.body);
  if (!lines.length) report('BLOCKED', 'body-fixtures', `it didn't run: ${run.error?.message ?? /^\w*Error.*$/m.exec(run.stderr)?.[0] ?? `exit ${run.status}`}`, 'Run this from a git checkout that holds scripts/body-fixtures.mjs.');
}

function checkPlayerSets() {
  const run = spawnSync(process.execPath, [join(root, 'scripts', 'player-sets.mjs')], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = `${run.stdout ?? ''}`.split('\n').filter((line) => /^(?:PASS|FAIL|BLOCKED) player-sets: /.test(line));
  for (const line of lines) report(line.split(' ', 1)[0], 'player-sets', line.slice(line.indexOf(': ') + 2), line.startsWith('PASS ') ? undefined : fixes.sets);
  if (!lines.length) report('BLOCKED', 'player-sets', `it didn't run: ${run.error?.message ?? /^\w*Error.*$/m.exec(run.stderr)?.[0] ?? `exit ${run.status}`}`, 'Run this from a git checkout that holds scripts/player-sets.mjs.');
}

function checkPlayerShaders() {
  const run = spawnSync(process.execPath, [join(root, 'scripts', 'player-shaders.mjs')], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = `${run.stdout ?? ''}`.split('\n').filter((line) => /^(?:PASS|FAIL|BLOCKED) player-shaders: /.test(line));
  for (const line of lines) report(line.split(' ', 1)[0], 'player-shaders', line.slice(line.indexOf(': ') + 2), line.startsWith('PASS ') ? undefined : fixes.shaders);
  if (!lines.length) report('BLOCKED', 'player-shaders', `it didn't run: ${run.error?.message ?? /^\w*Error.*$/m.exec(run.stderr)?.[0] ?? `exit ${run.status}`}`, 'Run this from a git checkout that holds scripts/player-shaders.mjs.');
}

async function checkLicenses(licenses) {
  const problems = ['allow', 'dev_allow'].filter((list) => !Array.isArray(licenses?.[list]) || licenses[list].some((name) => typeof name !== 'string' || !name.trim())).map((list) => `licenses.${list} is not a list of license names`);
  if (!Array.isArray(licenses?.exceptions)) problems.push('licenses.exceptions is not a list');
  else licenses.exceptions.forEach((row, index) => {
    for (const field of ['package', 'version', 'license', 'why']) if (typeof row?.[field] !== 'string' || !row[field].trim()) problems.push(`licenses.exceptions[${index}] has no ${field}`);
  });
  if (problems.length) return report('INVALID', 'licenses', `${config}: ${problems[0]}`, fixes.config);
  const reader = await import('./licenses.mjs').catch((error) => error);
  if (reader instanceof Error) return report('BLOCKED', 'licenses', `scripts/licenses.mjs could not be loaded (${reader.code ?? reader.message})`, 'Run this from a checkout that holds scripts/licenses.mjs.');
  for (const [state, message] of reader.licenseFindings(root, licenses)) report(state, 'licenses', message, { FAIL: fixes.license, BLOCKED: fixes.locks }[state]);
}

function readConfig() {
  let rules;
  try {
    rules = JSON.parse(readFileSync(join(root, config), 'utf8'));
  } catch (error) {
    return { error: error.code === 'ENOENT' ? `${config} is missing` : `${config}: ${error.code ? `cannot be read (${error.code})` : error.message}` };
  }
  const problems = [];
  const allowed = rules?.allowedFindings ?? [];
  if (!Array.isArray(allowed)) problems.push('allowedFindings is not a list');
  else allowed.forEach((entry, index) => {
    for (const field of ['path', 'kind', 'sha256', 'why']) if (typeof entry?.[field] !== 'string' || !entry[field].trim()) problems.push(`allowedFindings[${index}] has no ${field}`);
  });
  for (const [manifest, sections] of Object.entries(rules?.deps ?? {}))
    for (const [section, names] of Object.entries(sections ?? {}))
      for (const [name, entry] of Object.entries(names ?? {}))
        for (const field of ['spec', 'why']) if (typeof entry?.[field] !== 'string' || !entry[field].trim()) problems.push(`${manifest} ${section} ${name} has no ${field}`);
  const single = rules?.singleVersion ?? [];
  if (!Array.isArray(single) || single.some((name) => typeof name !== 'string' || !name.trim())) problems.push('singleVersion is not a list of crate names');
  return problems.length ? { error: `${config}: ${problems[0]}` } : { allowed, listed: rules.deps ?? {}, licenses: rules.licenses, single };
}

checkWorkflows();
checkAgentHooks();
let files;
try {
  // Tracked files plus new files git doesn't ignore, as the working tree has them.
  files = [...new Set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean))];
} catch (error) {
  report('BLOCKED', 'secrets', error.message, fixes.git);
  report('BLOCKED', 'deps', error.message, fixes.git);
  report('BLOCKED', 'security', error.message, fixes.git);
}
const rules = readConfig();
if (files) {
  if (rules.error && !rules.error.endsWith('is missing')) report('INVALID', 'secrets', rules.error, fixes.config);
  else checkSecrets(files, rules.allowed ?? []);
  if (rules.error) report('INVALID', 'deps', rules.error, fixes.config);
  else checkDeps(files, rules.listed);
  checkCards(files);
  checkSecurity(files);
  checkFlags(files);
  checkNodeLinks(files);
  checkLeftovers();
  noteSize();
}
if (rules.error) report('INVALID', 'licenses', rules.error, fixes.config);
else await checkLicenses(rules.licenses);
if (rules.error) report('INVALID', 'single-version', rules.error, fixes.config);
else checkSingleVersions(rules.single);
checkPhysicsBuild();
checkDisplayText();
checkBodyFixtures();
checkPlayerSets();
checkPlayerShaders();
const order = ['FAIL', 'INVALID', 'BLOCKED', 'PASS', 'NOTE'];
for (const { line, fix } of results.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))) console.log(fix ? `${line}\n  Fix: ${fix}` : line);
if (results.some(({ state }) => ['FAIL', 'INVALID', 'BLOCKED'].includes(state))) process.exitCode = 1;
