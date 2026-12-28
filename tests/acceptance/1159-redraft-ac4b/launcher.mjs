import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';
import { randomUUID } from 'node:crypto';

function recordedIds(root) {
  const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
  const page = (after) => new Promise((resolve, reject) => {
    const socket = net.connect(join(root, 'hub.sock'));
    let pending = '';
    let step = 0;
    const timer = setTimeout(() => { socket.destroy(); reject(Error('events.read gave no answer in 10 s')); }, 10_000); // deadline: a hub that never answers fails the run
    socket.on('error', (error) => { clearTimeout(timer); reject(error); });
    socket.setEncoding('utf8').on('data', (chunk) => {
      pending += chunk;
      for (let end = pending.indexOf('\n'); end >= 0; end = pending.indexOf('\n')) {
        const line = JSON.parse(pending.slice(0, end));
        pending = pending.slice(end + 1);
        if (step++ === 0) socket.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        else if (line.role === 'cli') socket.write(`${JSON.stringify({ v: 1, id: 1, method: 'events.read', params: { after, limit: 1000 } })}\n`);
        else if (line.id === 1) {
          clearTimeout(timer);
          socket.destroy();
          if (line.error) reject(Error(JSON.stringify(line.error)));
          else resolve(line.result.events);
        }
      }
    });
  });
  return (async () => {
    const ids = [];
    for (let after = 0; ;) {
      const rows = await page(after);
      if (!rows.length) return ids;
      ids.push(...rows.map((row) => row.id));
      after = rows.at(-1).log_pos;
    }
  })();
}

export function launcher() {
  const root = join(process.env.HOME, '.deepbuild');
  const script = JSON.parse(readFileSync(join(root, 'replay-script.json'), 'utf8'));
  const note = (line) => appendFileSync(script.trace, `${JSON.stringify(line)}\n`);
  const started = new Map();
  return {
    async planUsed() { return 0.01; },
    async work(run) {
      const seen = await recordedIds(root);
      const rules = join(run.cwd, script.file);
      const side = existsSync(rules) && readFileSync(rules, 'utf8').includes(script.rule) ? 'change' : 'base';
      const task = script.tasks.find((t) => run.prompt.includes(t.word));
      if (!task) {
        note({ kind: 'work', side, task: null, prompt: run.prompt, seen });
        return { ok: false };
      }
      const key = `${task.word} ${side}`;
      const nth = started.get(key) ?? 0;
      started.set(key, nth + 1);
      const quality = side === 'base' ? task.base : nth === 0 ? task.best : task.rest;
      note({ kind: 'work', side, task: task.word, nth, quality, seen });
      return { ok: true, result: `quality=${quality} nonce=${randomUUID()}`, usage: { input: 100, output: 20 } };
    },
    async judge(request) {
      const asked = script.tasks.some((t) => request.prompt.includes(t.word));
      note({ kind: asked ? 'judge' : 'control', labels: request.outputs.map((o) => o.label) });
      if (!asked) return request.outputs.map(({ label, text }) => ({ label, score: /^(?:diff --git |@@ |\+)/m.test(text) ? 0.9 : 0.1 }));
      return request.outputs.flatMap(({ label, text }) => {
        const found = /quality=([0-9.]+) nonce=/.exec(text);
        return found ? [{ label, score: Number(found[1]) }] : [];
      });
    },
  };
}
