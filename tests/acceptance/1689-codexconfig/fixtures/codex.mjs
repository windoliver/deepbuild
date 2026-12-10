import { appendFileSync } from 'node:fs';
import readline from 'node:readline';

const [log, version, hook] = process.env.D1689_CODEX_STUB.split('\n');
const note = (line) => appendFileSync(log, `${JSON.stringify({ argv: process.argv.slice(2), codexHome: process.env.CODEX_HOME ?? null, ...line })}\n`);
const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);

if (process.argv[2] !== 'app-server') {
  note({});
  process.stdout.write(process.argv.includes('--version') ? `codex-cli ${version}\n` : '[]\n');
  process.exit(0);
}

readline.createInterface({ input: process.stdin }).on('line', (raw) => {
  let request;
  try { request = JSON.parse(raw); } catch { return; }
  note({ method: request.method ?? null, params: request.params ?? null });
  if (request.id === 1) say({ id: 1, result: { userAgent: `codex/${version}` } });
  if (request.id === 2) {
    const cwd = request.params?.cwds?.[0] ?? process.cwd();
    say({ id: 2, result: { data: [{ cwd, hooks: [{ command: `exec '${hook}' codex Stop`, eventName: 'Stop', trustStatus: 'trusted', enabled: true }] }] } });
  }
});
process.stdin.on('end', () => process.exit(0));
