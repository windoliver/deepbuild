import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [core, logDir, ...args] = process.argv.slice(2);

const writerLayersOf = (presented) =>
  (Array.isArray(presented.layers) ? presented.layers : [])
    .filter((layer) => layer && typeof layer === 'object' && typeof layer.doc === 'string')
    .map((layer) => ({ doc: layer.doc, layer: layer.layer, band: layer.band, picture: layer.picture ?? null }));

const keptOf = (presented) => ({
  doc: presented.doc,
  rev: presented.rev,
  hash: presented.hash,
  rect: presented.rect,
  scale: presented.scale,
  layers: writerLayersOf(presented),
});

if (args[0] !== 'canvas') {
  const child = spawn(core, args, { stdio: 'inherit' });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 128 : 1)));
  child.on('error', () => process.exit(127));
} else {
  const log = join(logDir, `${process.pid}-${Date.now()}.jsonl`);
  const child = spawn(core, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => { try { child.kill(signal); } catch { } });
  child.stdin.on('error', () => undefined);
  process.stdin.on('data', (chunk) => child.stdin.write(chunk));
  process.stdin.on('end', () => child.stdin.end());
  createInterface({ input: child.stdout }).on('line', (line) => {
    process.stdout.write(`${line}\n`);
    let answer;
    try { answer = JSON.parse(line); } catch { return; }
    if (answer && typeof answer === 'object' && answer.presented && typeof answer.presented === 'object') {
      appendFileSync(log, `${JSON.stringify(keptOf(answer.presented))}\n`);
    }
  });
  child.on('close', (code, signal) => {
    process.exitCode = code ?? (signal ? 128 : 1);
    process.stdout.end();
    process.stdin.destroy();
  });
  child.on('error', () => process.exit(127));
}
