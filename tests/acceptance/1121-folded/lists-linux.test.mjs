import assert from 'node:assert/strict';
import test from 'node:test';
import { CHECKOUT, childEnv, HOURS, PLATFORM, run, sandbox, step, unrun } from './helpers.mjs';

test('#1121.fb8be588 off macOS, lists_1477\'s memory verdict is INCONCLUSIVE or BLOCKED naming the platform, never a pass', HOURS, async (t) => {
  if (process.platform === 'darwin' || process.platform === 'win32') return t.skip(unrun('a machine off macOS, as the Spark (Linux), with a display'));
  const box = sandbox(t);
  const built = await step(box, ['cargo', 'test', '--release', '--locked', '-p', 'deep-app', '--test', 'lists_1477', '--no-run', '--message-format=json-render-diagnostics'], 'building the lists_1477 bench');
  const bench = built.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'lists_1477' && message.executable)?.executable;
  assert.ok(bench, `cargo names the lists_1477 bench it built:\n${built.stdout.slice(-2000)}`);
  const arm = await run([bench, 'arm', 'blank'], { cwd: CHECKOUT, env: childEnv(box), box });
  const verdict = arm.stdout.trim().split('\n').reverse().map((line) => { try { return JSON.parse(line); } catch { return null; } }).find((one) => one && typeof one === 'object');
  assert.ok(verdict, `lists_1477 arm blank prints its verdict as a JSON line on ${PLATFORM} (exit ${arm.status}):\n${arm.stdout.slice(-2000)}\n${arm.stderr.slice(-2000)}`);
  assert.notEqual(verdict.status, 'measured', `off macOS the arm's working set is no reading, yet it reads measured, a pass: ${JSON.stringify(verdict)}`);
  assert.ok(['INCONCLUSIVE', 'BLOCKED'].includes(verdict.status), `the verdict is INCONCLUSIVE or BLOCKED: ${JSON.stringify(verdict)}`);
  const reason = String(verdict.reason ?? '');
  const platform = new RegExp(`\\b(?:${process.platform}|platform)\\b`, 'i');
  if (!platform.test(reason) && /window|frame/i.test(reason)) return t.skip(`INCONCLUSIVE: lists_1477 drew no window on ${PLATFORM} (${reason}), so its memory verdict was never reached; run it with a display (platform)`);
  assert.match(reason, platform, `the verdict names the platform it can't read memory on, ${process.platform}: ${JSON.stringify(verdict)}`);
});
