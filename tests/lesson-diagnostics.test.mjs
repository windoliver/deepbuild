import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { lessonRun } from './lesson-run.mjs';

test('lesson diagnostics pair tool replies without disclosing input, unknown codes or unrelated tools, and the session is given the four deep tools', t => {
  const { work, result } = lessonRun(t, `  writeFileSync('tools.txt', process.argv[process.argv.indexOf('--tools') + 1]);
  const use = (id, name, input = {document:'π'}) => ({type:'tool_use', id, name:'mcp__deep__deep_'+name, input});
  const reply = (id, body, is_error) => ({ type:'tool_result', tool_use_id:id, content:[{type:'text',text:JSON.stringify(body)}], is_error });
  const transcript_path = process.cwd() + '/session.jsonl';
  writeFileSync(transcript_path, [
    {type:'assistant',message:{content:[use('1','show'),use('2','run'),use('3','private'),use('4','claim'),use('5','kinds',{op:'list'})]}},
    {type:'user',message:{content:[reply('2',{code:'unavailable',remediation:'private'},true),reply('1',{outcome:'presented'},false),reply('4',{code:'private'},true),reply('5',{code:'unbound'},true)]}}
  ].map(row => JSON.stringify(row)).join('\\n'));
  emit('SessionStart', {transcript_path});
  process.stdin.on('data', () => emit('StopFailure', {}));
`);
  assert.equal(result.verdict, 'FAIL');
  assert.deepEqual(result.lessonTools, {
    allowed: ['deep_show', 'deep_kinds', 'deep_claim', 'deep_run'],
    calls: [
      { tool: 'deep_show', inputBytes: 17, outcome: 'presented', replyBytes: 23 },
      { tool: 'deep_run', inputBytes: 17, outcome: 'unavailable', replyBytes: 46 },
      { tool: 'deep_claim', inputBytes: 17, outcome: 'error', replyBytes: 18 },
      { tool: 'deep_kinds', inputBytes: 13, outcome: 'unbound', replyBytes: 18 },
    ],
  });
  const given = readFileSync(join(work, 'tools.txt'), 'utf8').split(',');
  for (const op of ['show', 'kinds', 'claim', 'run']) assert.ok(given.includes('mcp__deep__deep_' + op), op);
});
