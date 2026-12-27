import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { envWithout, median, ready, startHub, stop } from './cli-hub.mjs';
import { tempFolder } from './folders.mjs';
import { asApp } from './hub-socket.mjs';

const FILES = 200;

function skillFiles() {
  const files = { 'SKILL.md': '---\nname: shipnotes\ndescription: Writes the release notes for each change you ship.\n---\n\nWrite a short entry for each change.\n' };
  for (let i = 1; i < FILES; i++) {
    if (i % 4 === 0) files[`scripts/step-${i}.sh`] = `#!/bin/sh\nset -e\n${Array.from({ length: 40 }, (_, n) => `echo "step ${i} line ${n}" >> notes.log`).join('\n')}\n`;
    else files[`notes/part-${i}.md`] = `# Part ${i}\n\n${Array.from({ length: 40 }, (_, n) => `Line ${n} of part ${i}: say what changed and why.`).join('\n')}\n\n\`\`\`sh\ngit log --oneline -n ${i}\n\`\`\`\n`;
  }
  return files;
}

const dir = tempFolder('deep-skill-audit-bench-');
const home = join(dir, 'home');
const repo = join(dir, 'source');
const loginPath = '/usr/bin:/bin';
const env = { ...envWithout('GIT_'), HOME: home, LC_ALL: 'C' };
mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
writeFileSync(join(home, '.deepbuild', 'config.json'), JSON.stringify({ runner: { login_path: loginPath } }));
for (const [rel, text] of Object.entries(skillFiles())) {
  const file = join(repo, 'skills/shipnotes', rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, { mode: rel.endsWith('.sh') ? 0o755 : 0o644 });
}
const git = (...args) => execFileSync('git', args, { cwd: repo, env: { ...env, GIT_AUTHOR_NAME: 'bench', GIT_AUTHOR_EMAIL: 'bench@example.invalid', GIT_COMMITTER_NAME: 'bench', GIT_COMMITTER_EMAIL: 'bench@example.invalid' }, encoding: 'utf8' }).trim();
git('init', '-q');
git('add', '-A');
git('commit', '-q', '-m', 'skill');
const commit = git('rev-parse', 'HEAD');

const hub = startHub(env);
try {
  await ready(hub);
  const app = await asApp(home, join(home, '.deepbuild', 'hub.sock'));
  const runs = [];
  for (let i = 0; i <= 5; i++) {
    const t0 = performance.now();
    const plan = await app.call('agents.propose', { via: 'app', agents: ['claude-code'], skill: { repo, commit, path: 'skills/shipnotes' } });
    const ms = performance.now() - t0;
    if (plan.files?.length !== FILES) throw Error(`the plan names ${plan.files?.length} files, not the skill's ${FILES}`);
    if (i > 0) runs.push(ms);
  }
  app.close();
  console.log(JSON.stringify({ proposeMs: median(runs), files: FILES }));
} finally {
  await Promise.race([stop(hub), sleep(10_000)]);
  rmSync(dir, { recursive: true, force: true });
}
