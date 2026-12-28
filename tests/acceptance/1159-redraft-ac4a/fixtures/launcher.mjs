import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LOG = fileURLToPath(new URL('./launcher.log', import.meta.url));
const SCRIPT = JSON.parse(readFileSync(fileURLToPath(new URL('./launcher.json', import.meta.url)), 'utf8'));
const given = new Map();

const logLine = (entry) => appendFileSync(LOG, `${JSON.stringify({ at: Date.now(), ...entry })}\n`);
const sawRule = (cwd) => {
  const file = join(cwd, 'CLAUDE.md');
  return existsSync(file) && readFileSync(file, 'utf8').includes(SCRIPT.marker);
};
const taskOf = (prompt) => SCRIPT.tasks.find((t) => prompt.includes(t.prompt));
const nextScore = (task, side) => {
  const key = `${task.prompt}\u0000${side}`;
  const k = given.get(key) ?? 0;
  given.set(key, k + 1);
  const scores = side === 'rule' ? task.rule : task.plain;
  return scores[k % scores.length];
};

export default function launcherFor() {
  return {
    async work(run) {
      const saw = sawRule(run.cwd);
      const nonce = randomBytes(8).toString('hex');
      const text = `saw the rule: ${saw ? 'yes' : 'no'}\nnonce: ${nonce}\n`;
      mkdirSync(join(run.cwd, 'notes'), { recursive: true });
      writeFileSync(join(run.cwd, 'notes', 'answer.md'), text);
      logLine({ call: 'work', cwd: run.cwd, prompt: run.prompt, saw });
      return { ok: true, result: text, usage: saw ? { input: 800, output: 100 } : { input: 900, output: 100 } };
    },
    async judge(request) {
      const task = taskOf(request.prompt);
      const grades = request.outputs.map((o) => {
        if (o.text.includes('Math.ceil')) return { label: o.label, score: 1 };
        if (!task || !/saw the rule: (yes|no)/.test(o.text)) return { label: o.label, score: 0 };
        return { label: o.label, score: nextScore(task, o.text.includes('saw the rule: yes') ? 'rule' : 'plain') };
      });
      logLine({ call: 'judge', task: task?.prompt ?? null, grades });
      return grades;
    },
    async planUsed() {
      return 0.01;
    },
  };
}
