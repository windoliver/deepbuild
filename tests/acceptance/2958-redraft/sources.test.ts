import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { judgeTokenSites, readScannedSources, SCANNED, type SourceFile, type Verdict } from './token-sites.ts';

const AC3 = '#2958.2a729810';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));

const HUB_WITH_THE_ONE_FUNCTION = [
  'use std::path::{Path, PathBuf};',
  '',
  'pub fn root() -> PathBuf {',
  '    PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".deepbuild")',
  '}',
  '',
  'fn braces<\'a>(s: &\'a str, at: [u8; 2]) -> char {',
  '    let _ = (s, at, "}", r#"}"}"#);',
  '    \'}\'',
  '}',
  '',
  'pub fn token_file(socket: &Path, _scratch: [u8; 0]) -> PathBuf {',
  '    let beside = socket.with_file_name("control.token");',
  '    let closing = "}";',
  '    let _ = closing;',
  '    if beside.exists() { beside } else { root().join("control.token") }',
  '}',
  '',
  'pub fn app() -> PathBuf {',
  '    /* the old site read root().join("control.token") here */',
  '    // and before it, root().join("control.token") too',
  '    token_file(&root().join("hub.sock"), [])',
  '}',
  '',
  '#[cfg(test)]',
  'mod tests {',
  '    #[test]',
  '    fn beside_the_socket_first() {',
  '        let dir = std::env::temp_dir();',
  '        std::fs::write(dir.join("control.token"), "x").unwrap();',
  '    }',
  '}',
  '',
].join('\n');

const REPLICA_THAT_CALLS_IT = [
  'fn run() {',
  '    let token = deep_app::hub::token_file(&deep_app::hub::address());',
  '    let _ = token;',
  '}',
  '',
].join('\n');

const replicaJoiningItself = (literal: string) => [
  'fn run() {',
  '    let token = deep_app::hub::token_file(&deep_app::hub::address());',
  '    let _ = token;',
  '}',
  '',
  'fn live() {',
  `    let token = deep_app::hub::root().join(${literal});`,
  '    let _ = token;',
  '}',
  '',
].join('\n');

const HUB_WITH_A_NAMED_FILE = [
  'pub const TOKEN_NAME: &str = "control.token";',
  '',
  'pub fn token_file(socket: &std::path::Path) -> std::path::PathBuf {',
  '    socket.with_file_name(TOKEN_NAME)',
  '}',
  '',
].join('\n');

const MAIN_JOINING_THE_NAME = [
  'fn main() {',
  '    let token = deep_app::hub::root().join(deep_app::hub::TOKEN_NAME);',
  '    let _ = token;',
  '}',
  '',
].join('\n');

const HUB_WITH_A_SECOND_FUNCTION = `${HUB_WITH_THE_ONE_FUNCTION}\npub fn check() -> PathBuf {\n    root().join("control.token")\n}\n`;

const HUB_WITHOUT_ANY_SITE = HUB_WITH_THE_ONE_FUNCTION.replaceAll('control.token', 'hub.sock');

const REPLICA_WITH_THE_ONE_FUNCTION = [
  'pub fn token_file(socket: &std::path::Path) -> std::path::PathBuf {',
  '    socket.with_file_name("control.token")',
  '}',
  '',
].join('\n');

const lastLineOf = (text: string, needle: string): number => {
  const at = text.lastIndexOf(needle);
  if (at === -1) throw Error(`BLOCKED: the twin has no ${JSON.stringify(needle)}`);
  return text.slice(0, at).split('\n').length;
};

interface Twin { name: string; files: SourceFile[]; ok: boolean; names: string[] }

const twins: Twin[] = [
  {
    name: 'the one function in deep-app, a comment, a test module and braces in strings and chars',
    files: [{ path: 'crates/deep-app/src/hub.rs', text: HUB_WITH_THE_ONE_FUNCTION }, { path: 'crates/deep-replica/src/main.rs', text: REPLICA_THAT_CALLS_IT }],
    ok: true,
    names: [],
  },
  {
    name: 'a replica function that joins the token onto a root itself',
    files: [{ path: 'crates/deep-app/src/hub.rs', text: HUB_WITH_THE_ONE_FUNCTION }, { path: 'crates/deep-replica/src/live.rs', text: replicaJoiningItself('"control.token"') }],
    ok: false,
    names: [`crates/deep-replica/src/live.rs:${lastLineOf(replicaJoiningItself('"control.token"'), 'control.token')}`],
  },
  {
    name: 'a replica function that joins the token as a raw string',
    files: [{ path: 'crates/deep-app/src/hub.rs', text: HUB_WITH_THE_ONE_FUNCTION }, { path: 'crates/deep-replica/src/live.rs', text: replicaJoiningItself('r#"control.token"#') }],
    ok: false,
    names: [`crates/deep-replica/src/live.rs:${lastLineOf(replicaJoiningItself('r#"control.token"#'), 'control.token')}`],
  },
  {
    name: 'a second function in the same file',
    files: [{ path: 'crates/deep-app/src/hub.rs', text: HUB_WITH_A_SECOND_FUNCTION }],
    ok: false,
    names: [`crates/deep-app/src/hub.rs:${lastLineOf(HUB_WITH_A_SECOND_FUNCTION, 'control.token')}`],
  },
  {
    name: 'a constant holding the name, used outside the one function',
    files: [{ path: 'crates/deep-app/src/hub.rs', text: HUB_WITH_A_NAMED_FILE }, { path: 'crates/deep-app/src/main.rs', text: MAIN_JOINING_THE_NAME }],
    ok: false,
    names: [`crates/deep-app/src/main.rs:${lastLineOf(MAIN_JOINING_THE_NAME, 'TOKEN_NAME')}`],
  },
  {
    name: 'no site at all',
    files: [{ path: 'crates/deep-app/src/hub.rs', text: HUB_WITHOUT_ANY_SITE }, { path: 'crates/deep-replica/src/main.rs', text: REPLICA_THAT_CALLS_IT }],
    ok: false,
    names: [],
  },
  {
    name: 'the one function in deep-replica rather than deep-app',
    files: [{ path: 'crates/deep-app/src/hub.rs', text: HUB_WITHOUT_ANY_SITE }, { path: 'crates/deep-replica/src/token.rs', text: REPLICA_WITH_THE_ONE_FUNCTION }],
    ok: false,
    names: [`crates/deep-replica/src/token.rs:${lastLineOf(REPLICA_WITH_THE_ONE_FUNCTION, 'control.token')}`],
  },
];

const misjudged = (twin: Twin, verdict: Verdict): string | undefined => {
  if (verdict.ok !== twin.ok) return `judged ${verdict.ok ? 'passing' : 'failing'}: ${verdict.message}`;
  const missing = twin.names.filter((place) => !verdict.message.includes(place));
  return missing.length ? `failed without naming ${missing.join(', ')}: ${verdict.message}` : undefined;
};

it(`${AC3} a source site in crates/deep-app/src or crates/deep-replica/src that names control.token outside the one function fails, naming its file and line`, () => {
  for (const twin of twins) {
    const wrong = misjudged(twin, judgeTokenSites(twin.files));
    if (wrong) throw Error(`BLOCKED: the source reader misjudges its twin "${twin.name}": ${wrong}`);
  }
  for (const dir of SCANNED) if (!existsSync(join(REPO, dir))) throw Error(`BLOCKED: no ${dir} in this checkout`);
  const sources = readScannedSources(REPO);
  const scanned = new Set(sources.map((file) => file.path.split('/').slice(0, 2).join('/')));
  if (!scanned.has('crates/deep-app') || !scanned.has('crates/deep-replica')) throw Error(`BLOCKED: the reader found Rust sources in only ${[...scanned].join(', ')}`);
  const verdict = judgeTokenSites(sources);
  expect(verdict.ok, `${AC3} ${verdict.message}`).toBe(true);
});
