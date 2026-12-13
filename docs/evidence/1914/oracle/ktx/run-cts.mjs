import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ENGINE = process.env.KTX_DIR ?? new URL('../../../../packages/jobs/engine/ktx', import.meta.url).pathname;
const CTS = process.env.CTS_DIR ?? 'clitests';
const CASES = (process.env.CASES ?? [
  'tests/create/colorspaces_png.json',
  'tests/create/colorspaces_assign_tf_linear.json',
  'tests/create/colorspaces_assign_tf_srgb.json',
  'tests/create/colorspaces_assign_primaries_png.json',
  'tests/validate/error_6304_InvalidColorSpaceGLTFBU.json',
  'tests/validate/error_3101_InvalidSupercompressionGLTFBU.json',
  'tests/validate/error_3102_InvalidTextureTypeGLTFBU.json',
].join(',')).split(',');
const WASM = readFileSync(join(ENGINE, 'ktx.wasm'));
const createKtx = require(join(ENGINE, 'ktx.cjs'));

function pyFormatField(name, args) {
  const m = /^([^[\]]+)((?:\[[^\]]+\])*)$/.exec(name);
  if (!m) throw Error(`ValueError: bad format field '${name}'`);
  if (!(m[1] in args)) throw Error(`KeyError: '${m[1]}'`);
  let v = args[m[1]];
  for (const [, key] of m[2].matchAll(/\[([^\]]+)\]/g)) {
    const k = /^\d+$/.test(key) ? Number(key) : key;
    if (v === null || typeof v !== 'object' || !(k in v)) throw Error(`KeyError: '${key}'`);
    v = v[k];
  }
  if (typeof v === 'string') return v;
  if (Number.isInteger(v)) return String(v);
  throw Error(`format of ${typeof v} not reproduced: ${JSON.stringify(v)}`);
}

const ctxEval = (value, args) => value.replace(/\$\{([a-zA-Z0-9_\-[\]']+)\}/g, (_, name) => pyFormatField(name, args));

const pySlice = (cps, start, stop) => cps.slice(start, stop < 0 ? cps.length + stop : stop).join('');
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\/\-#&~ \t\n\r\v\f]/g, (c) => ({ '\t': '\\t', '\n': '\\n', '\r': '\\r', '\v': '\\v', '\f': '\\f' })[c] ?? `\\${c}`);

function ctxMatch(expected, actual, args) {
  const cps = Array.from(ctxEval(expected, args));
  const at = (from) => { const i = cps.indexOf('`', from); return i; };
  let inside = false;
  let pos = at(0);
  let regex = reEscape(pySlice(cps, 0, pos));
  while (pos >= 0) {
    inside = !inside;
    const start = pos + 1;
    pos = at(start);
    regex += inside ? pySlice(cps, start, pos) : reEscape(pySlice(cps, start, pos));
  }
  return new RegExp(`^(?:${regex})`).test(actual);
}

const pyReadText = (path) => readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');

async function runKtx(argv, cwdFiles) {
  const out = [];
  const err = [];
  let tail = false;
  const m = await createKtx({
    wasmBinary: WASM,
    stdin: () => null,
    print: (t) => out.push(tail ? t : `${t}\n`),
    printErr: (t) => err.push(tail ? t : `${t}\n`),
  });
  m.FS.mkdir('/cts');
  for (const rel of cwdFiles) {
    m.FS.mkdirTree(join('/cts', dirname(rel)));
    m.FS.writeFile(join('/cts', rel), readFileSync(join(CTS, rel)));
  }
  m.FS.chdir('/cts');
  let status;
  try { status = m.callMain(argv); m._fflush(0); } catch (e) { status = typeof e?.status === 'number' ? e.status : 1; }
  process.exitCode = 0;
  tail = true;
  for (const fd of [1, 2]) { const s = m.FS.getStream(fd); if (s) m.FS.close(s); }
  const read = (rel) => { try { return Buffer.from(m.FS.readFile(join('/cts', rel))); } catch { return null; } };
  return { status, stdout: out.join('').replace(/\r\n/g, '\n'), stderr: err.join('').replace(/\r\n/g, '\n'), read };
}

function firstByteDiff(a, b) {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  const hex = (buf) => buf.subarray(Math.max(0, i - 8), i + 24).toString('hex').replace(/(..)/g, '$1 ').trim();
  return `first differing byte at offset ${i} (output ${a.length} bytes, golden ${b.length} bytes)\n        output[${Math.max(0, i - 8)}..]: ${hex(a)}\n        golden[${Math.max(0, i - 8)}..]: ${hex(b)}`;
}

function firstTextDiff(actual, golden) {
  const a = actual.split('\n');
  const g = golden.split('\n');
  for (let i = 0; i < Math.max(a.length, g.length); i++) {
    if (a[i] !== g[i]) return `first differing line ${i + 1}\n        output: ${JSON.stringify(a[i] ?? '<none>')}\n        golden: ${JSON.stringify(g[i] ?? '<none>')}`;
  }
  return 'texts equal';
}

const summary = [];
let anyFailed = false;
for (const caseFile of CASES) {
  const testcase = JSON.parse(readFileSync(join(CTS, caseFile), 'utf8'));
  for (const key of ['description', 'command', 'status']) if (!(key in testcase)) throw Error(`Missing '${key}' from JSON test case`);
  const names = Object.keys(testcase.args ?? {});
  let subcases = [{}];
  for (const name of names) subcases = subcases.flatMap((s) => testcase.args[name].map((v) => ({ ...s, [name]: v })));

  console.log(`Executing test case '${caseFile}'...`);
  const messages = [];
  let passed = 0;
  let failed = 0;
  let strictStdoutMismatch = 0;
  const notes = [];
  for (const [index, subcase] of subcases.entries()) {
    const msgs = [];
    let subFailed = false;
    let cmdFailed = false;
    let output = { stdout: '', stderr: '' };
    messages.push(`  ${ctxEval(testcase.command, subcase)}`);
    let ran = null;
    try {
      const cmdArgs = ctxEval(testcase.command, subcase).split(' ').filter(Boolean);
      if ('stdin' in testcase) throw Error('stdin cases are not reproduced by this runner');
      const inputs = cmdArgs.slice(1).filter((a) => existsSync(join(CTS, a)) && statSync(join(CTS, a)).isFile());
      ran = await runKtx(cmdArgs.slice(1), inputs);
      let anyStatus = false;
      let expectedStatus;
      if (typeof testcase.status === 'string') {
        const expr = ctxEval(testcase.status, subcase);
        if (expr === '*') anyStatus = true;
        else if (/^\s*[+-]?\d+\s*$/.test(expr)) expectedStatus = Number(expr);
        else throw Error(`ValueError: invalid literal for int(): '${expr}'`);
      } else expectedStatus = testcase.status;
      if (!anyStatus && ran.status !== expectedStatus) {
        msgs.push(`Expected return code '${expectedStatus}' but got '${ran.status}'`);
        subFailed = true;
      }
      if ('outputTolerance' in testcase || 'stdoutBinary' in testcase) throw Error('outputTolerance/stdoutBinary cases are not reproduced by this runner');
      output = { stdout: ran.stdout, stderr: ran.stderr };
    } catch (e) {
      msgs.push('Failed to execute command:', `  ${ctxEval(testcase.command, subcase)}`, '  Exception:', String(e?.message ?? e));
      output.stderr += String(e);
      cmdFailed = true;
      subFailed = true;
    }
    try {
      for (const std of ['stdout', 'stderr']) {
        let ref = '';
        let refName = null;
        if (std in testcase) {
          refName = ctxEval(testcase[std], subcase);
          if (!existsSync(join(CTS, refName))) {
            msgs.push(`Cannot find reference ${std} file '${refName}'`);
            subFailed = true;
            continue;
          }
          ref = pyReadText(join(CTS, refName));
        }
        const matching = ctxMatch(ref, output[std], subcase);
        if (refName && !cmdFailed && output[std] !== ctxEval(ref, subcase)) {
          strictStdoutMismatch++;
          notes.push(`    subcase #${index + 1} ${std}: CTS comparison ${matching ? 'matched' : 'mismatched'}; not identical to '${refName}': ${firstTextDiff(output[std], ctxEval(ref, subcase))}`);
        }
        if (!matching) {
          if (refName) msgs.push(`Mismatch between ${std} and reference file '${refName}'`, `  ${firstTextDiff(output[std], ctxEval(ref, subcase))}`);
          else msgs.push(`Expected no ${std} but ${std} is not empty`);
          subFailed = true;
        }
      }
      for (const [curT, refT] of Object.entries(testcase.outputs ?? {})) {
        const cur = ctxEval(curT, subcase);
        const ref = ctxEval(refT, subcase);
        const got = ran?.read(cur) ?? null;
        let found = true;
        if (!got) { msgs.push(`Cannot find output file '${cur}'`); subFailed = true; found = false; }
        if (!existsSync(join(CTS, ref))) { msgs.push(`Cannot find reference file '${ref}' for output file '${cur}'`); subFailed = true; found = false; }
        if (found) {
          const golden = readFileSync(join(CTS, ref));
          if (!got.equals(golden)) {
            msgs.push(`Mismatch between output file '${cur}' and reference file '${ref}'`, `  ${firstByteDiff(got, golden)}`);
            subFailed = true;
          }
        }
      }
    } catch (e) {
      msgs.push('Failed to check results of command:', `  ${ctxEval(testcase.command, subcase)}`, '  Exception:', String(e?.message ?? e));
      subFailed = true;
    }
    if (subFailed) {
      messages.push(`    Subcase #${index + 1} FAILED:`, ...msgs.map((x) => `      ${x}`));
      if (ran) messages.push(`      stdout was: ${JSON.stringify(output.stdout.slice(0, 600))}`, `      stderr was: ${JSON.stringify(output.stderr.slice(0, 600))}`);
      failed++;
    } else passed++;
  }
  for (const msg of messages) console.log(msg);
  console.log('Subcase summary:');
  console.log(`  Passed:  ${passed}`);
  console.log('  Skipped: 0');
  console.log(`  Failed:  ${failed}`);
  console.log(`  Total:   ${subcases.length}`);
  if (notes.length) { console.log(`  Stricter-than-CTS stdout check (exact text equality, not part of the CTS verdict): ${strictStdoutMismatch} not identical`); for (const n of notes) console.log(n); }
  else if ('stdout' in testcase) console.log('  Stricter-than-CTS stdout check (exact text equality, not part of the CTS verdict): all identical');
  console.log('');
  summary.push({ caseFile, total: subcases.length, passed, failed, strict: 'stdout' in testcase ? (strictStdoutMismatch ? `${strictStdoutMismatch} not identical` : 'all identical') : 'n/a' });
  if (failed) anyFailed = true;
}

console.log('Case | Subcases | Passed | Failed | Verdict | stdout exact-equality');
for (const s of summary) console.log(`${s.caseFile} | ${s.total} | ${s.passed} | ${s.failed} | ${s.failed ? 'FAIL' : 'PASS'} | ${s.strict}`);
process.exitCode = anyFailed ? 1 : 0;
