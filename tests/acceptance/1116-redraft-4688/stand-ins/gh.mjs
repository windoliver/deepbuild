import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const state = process.env.GH_1116_STATE;
const args = process.argv.slice(2);
appendFileSync(join(state, 'calls.jsonl'), `${JSON.stringify(args)}\n`);
const flag = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const refuse = (why) => {
  process.stderr.write(`gh stand-in: ${why}\n`);
  process.exit(1);
};
const [noun, verb, number] = args;
if (noun !== 'issue') refuse(`no command ${noun}`);

if (verb === 'create') {
  const made = 9900 + readdirSync(state).filter((name) => name.startsWith('created-')).length;
  writeFileSync(join(state, `created-${made}.json`), JSON.stringify({ number: made, title: flag('--title'), body: flag('--body') }));
  process.stdout.write(`https://example.invalid/fixture/issues/${made}\n`);
  process.exit(0);
}

const path = join(state, `issue-${number}.json`);
if (!existsSync(path)) refuse(`could not resolve to an issue with the number of ${number}`);
const issue = JSON.parse(readFileSync(path, 'utf8'));
if (verb === 'view') {
  const fields = (flag('--json') ?? '').split(',').filter(Boolean);
  process.stdout.write(`${JSON.stringify(Object.fromEntries(fields.map((field) => [field, issue[field]])))}\n`);
  process.exit(0);
}
if (verb === 'close') {
  issue.state = 'CLOSED';
  if (flag('--comment') !== undefined) issue.comments.push(flag('--comment'));
} else if (verb === 'comment') {
  issue.comments.push(flag('--body'));
} else if (verb === 'edit') {
  if (flag('--body') !== undefined) issue.body = flag('--body');
} else {
  refuse(`no command issue ${verb}`);
}
writeFileSync(path, JSON.stringify(issue));
