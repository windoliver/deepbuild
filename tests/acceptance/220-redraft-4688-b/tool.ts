import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

export const CRITERION = '#220.e4f3b85e';
export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TOOL = join(REPO, 'packages', 'jobs', 'typeset', 'tool', 'typeset.mjs');
export const FORTY_GLYPHS = String.raw`\exp x = \sum_{n=0}^{\infty} \frac{x^n}{n!} = 1 + x + \frac{x^2}{2!} + \frac{x^3}{3!} + \frac{x^4}{4!} + \frac{x^5}{5!} + \cdots`;
export const ANOTHER = 'a^2 + b^2 = c^2';

export interface Answer { source: string; sent: number; at: number; svg: string; probe: Record<string, unknown> }
export interface ToolRun { started: number; answers: Answer[]; status: number | null; signal: string | null; stderr: string; told: string }

const requestLine = (source: string): string => `${JSON.stringify({ params: { syntax: 'latex_math', source } })}\n`;

function answerOf(line: string, source: string, sent: number, at: number): Answer {
  const parsed = JSON.parse(line) as { outputs?: { svg?: string; probe?: string } };
  const svg = Buffer.from(parsed.outputs?.svg ?? '', 'base64').toString('utf8');
  const probeText = Buffer.from(parsed.outputs?.probe ?? '', 'base64').toString('utf8');
  const probe = (probeText ? JSON.parse(probeText) : {}) as Record<string, unknown>;
  return { source, sent, at, svg, probe };
}

export function typesetInFreshTool(sources: string[]): Promise<ToolRun> {
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const name of Object.keys(env)) if (name.startsWith('DEEP_')) delete env[name];
    const answers: Answer[] = [];
    let stdout = '';
    let stderr = '';
    let sent = 0;
    const started = performance.now();
    const child = spawn(process.execPath, [TOOL], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const ask = (): void => {
      const source = sources[answers.length];
      if (source === undefined) {
        child.stdin.end();
        return;
      }
      sent = performance.now();
      child.stdin.write(requestLine(source));
    };
    // deadline: a tool answers three formulas in about a second even cold; one that hangs is stopped so the run fails instead of holding the lane
    const stop = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => { stderr += chunk; });
    child.stdout.on('data', (chunk: string) => {
      const at = performance.now();
      stdout += chunk;
      for (let cut = stdout.indexOf('\n'); cut >= 0; cut = stdout.indexOf('\n')) {
        const line = stdout.slice(0, cut);
        stdout = stdout.slice(cut + 1);
        const source = sources[answers.length];
        if (!line.trim() || source === undefined) continue;
        answers.push(answerOf(line, source, sent, at));
        ask();
      }
    });
    child.on('close', (status, signal) => {
      clearTimeout(stop);
      const told = `node ${TOOL} asked ${sources.length} formulas, answered ${answers.length}, ended ${status ?? signal}${stderr ? `, stderr: ${stderr.slice(-2000)}` : ''}`;
      resolve({ started, answers, status, signal, stderr, told });
    });
    ask();
  });
}
