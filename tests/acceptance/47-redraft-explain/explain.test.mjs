import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { cleanup, explainAll, factsOf, ruleProblem, sessions } from './helpers.mjs';

after(cleanup);

test('#47.9e03b1e8 deep explain names, for every expected event of every corpus session, the facts entry that mapped it and the session\'s agent version', { timeout: 1_800_000 }, async () => { // deadline: the whole corpus explained twice ends as a failure if it hangs
  const list = sessions();
  assert.ok(list.length >= 20, `the corpus holds ${list.length} recorded sessions; expected the recorded sets of #47`);
  assert.ok(list.some((one) => one.agent === 'claude-code') && list.some((one) => one.agent === 'codex'), 'the corpus holds both Claude Code and Codex sessions');
  const results = await explainAll(list);
  const problems = [];
  let explained = 0;
  list.forEach((session, at) => {
    const { json, text } = results[at];
    const say = (why) => problems.push(`${session.where}: ${why}`);
    if (json.code !== 0) return say(`deep explain --json exited ${json.code}: ${json.stderr.trim().split('\n')[0]}`);
    if (text.code !== 0) return say(`deep explain exited ${text.code}: ${text.stderr.trim().split('\n')[0]}`);
    const facts = factsOf(session.meta.agent);
    const factsPath = `adapters/${session.meta.agent}.facts.json`;
    let lines;
    try {
      lines = json.stdout.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
    } catch (error) {
      return say(`deep explain --json printed a line that is not JSON: ${error.message}`);
    }
    const texts = text.stdout.split('\n').filter((line) => line.trim());
    const expected = session.rows.flatMap((row, index) => (row.expect ?? []).map((event) => ({ row: index + 1, event, payload: row.payload })));
    if (lines.length !== expected.length) return say(`deep explain --json gave ${lines.length} event lines; the corpus expects ${expected.length} events`);
    if (texts.length !== expected.length) return say(`deep explain gave ${texts.length} lines in words; the corpus expects ${expected.length} events`);
    expected.forEach(({ row, event, payload }, index) => {
      const line = lines[index];
      const where = `events.jsonl line ${row}, ${payload.hook_event_name} -> ${event.kind}`;
      if (line.line !== row) say(`${where}: explained as line ${line.line}`);
      if (line.kind !== event.kind) say(`${where}: explained as ${JSON.stringify(line.kind)}`);
      if (session.meta.version !== session.version) say(`${where}: the corpus's session.json names version ${JSON.stringify(session.meta.version)}, not its folder's ${session.version}`);
      if (line.version !== session.version) say(`${where}: names version ${JSON.stringify(line.version)}, not the session's agent version ${session.version}`);
      if (line.facts !== factsPath) say(`${where}: names facts ${JSON.stringify(line.facts)}, not ${factsPath}`);
      const wrong = ruleProblem(facts, line.rule, event, payload);
      if (wrong) say(`${where}: ${wrong}`);
      const words = texts[index];
      if (!words.includes(String(line.rule)) || !words.includes(factsPath)) say(`${where}: the line in words, ${JSON.stringify(words)}, does not name the rule ${factsPath}#${line.rule}`);
      if (!new RegExp(`\\(${session.meta.agent.replaceAll('.', '\\.')} ${session.version.replaceAll('.', '\\.')}(?![\\w-]|\\.\\d)`).test(words)) say(`${where}: the line in words, ${JSON.stringify(words)}, does not name ${session.meta.agent} ${session.version}`);
      explained += 1;
    });
  });
  assert.deepEqual(problems, [], `deep explain did not name the rule and the agent version behind each event:\n${problems.join('\n')}`);
  assert.ok(explained >= 100, `only ${explained} events were explained across the corpus`);
});
