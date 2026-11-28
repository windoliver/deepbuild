import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';

const [file, ...rest] = process.argv.slice(2);
const { T2570R5_LAUNCHER: launcher, T2570R5_CONFIRM: confirm, T2570R5_PRELOAD: preload, T2570R5_SANDBOX: sandbox } = process.env;
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const quoted = (s) => `"${s.replace(/(["\\])/g, '\\$1')}"`;
const refuse = (why) => {
  process.stderr.write(`confirming stand-in: ${why}; nothing was handed to the service manager\n`);
  process.exit(2);
};

if (!file || !sandbox || !confirm || !launcher) refuse(`expected a definition file and the sandbox's settings, got ${JSON.stringify(process.argv.slice(2))}`);
let real;
try { real = realpathSync(file); } catch (error) { refuse(`the definition ${file} can't be read: ${error.message}`); }
const inside = realpathSync(sandbox) + sep;
if (!real.startsWith(inside)) refuse(`the definition ${file} is outside the sandbox ${sandbox}`);

let text = readFileSync(real, 'utf8');
const option = preload ? `--import=${preload}` : '';
if (/<plist/.test(text)) {
  text = text.replace(/(<key>EnvironmentVariables<\/key>\s*<dict>)/, `$1\n    <key>DEEP_HUB_TEST_CONFIRM</key>\n    <string>${xml(confirm)}</string>`);
  if (option) text = text.replace(/(<key>ProgramArguments<\/key>\s*<array>\s*<string>[\s\S]*?<\/string>)/, `$1\n    <string>${xml(option)}</string>`);
} else {
  text = text.replace(/^(Environment=.*)$/m, `$1 ${quoted(`DEEP_HUB_TEST_CONFIRM=${confirm}`)}`);
  if (option) text = text.replace(/^(ExecStart=(?:"(?:[^"\\]|\\.)*"|\S+))/m, `$1 ${quoted(option)}`);
}
const copies = join(inside, 'confirming-definitions');
mkdirSync(copies, { recursive: true });
const copy = join(copies, basename(real));
writeFileSync(copy, text);
const run = spawnSync(launcher, [copy, ...rest], { stdio: 'inherit' });
process.exit(run.status ?? 1);
