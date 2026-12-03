import { afterAll, describe, expect, it } from 'vitest';
import { AC1, ClaudeSession, ROOT_RULE, RULE_FILES, cleanup, gameWorld, globsOf, pageShown, ruleOnPage, startHub, stopHub, syncRules } from './helpers.ts';

afterAll(cleanup, 180_000);

describe('#1292 Claude Code path-scoped rules on the rules page', () => {
  it(`${AC1} in a fixture repo with 14 .claude/rules/*.md files, the rules page lists every rule with its file and globs`, async () => {
    const w = gameWorld();
    expect(RULE_FILES.length, 'the fixture holds 14 .claude/rules/*.md files').toBe(14);
    const hub = await startHub(w);
    try {
      await new ClaudeSession(w).start();
      const { page, said } = await syncRules(w);
      const missing: string[] = [];
      const misplaced: string[] = [];
      for (const f of RULE_FILES) {
        const file = `.claude/rules/${f.name}`;
        const want = f.globs.length ? [...f.globs].sort() : ['all'];
        for (const text of f.rules) {
          const line = ruleOnPage(page, file, text);
          if (!line) missing.push(`${file} ("${text}")`);
          else if (JSON.stringify(globsOf(line.scope)) !== JSON.stringify(want)) misplaced.push(`${file} ("${text}") has scope ${JSON.stringify(line.scope)}, not ${f.globs.length ? `its paths: globs ${JSON.stringify(f.globs)}` : 'all (the file has no paths:, so it applies to the whole repo)'}`);
        }
      }
      expect(missing, `AC1 the rules page must list every rule of the 14 .claude/rules/*.md files with its file; ${missing.length} of the ${RULE_FILES.flatMap((f) => f.rules).length} are not on it, starting with ${missing[0] ?? 'none'}: ${missing.join(', ')}. The page holds ${pageShown(page)}; deep rules sync: ${said}`).toEqual([]);
      expect(ruleOnPage(page, 'CLAUDE.md', ROOT_RULE), `AC1 the root CLAUDE.md's rule stays on the page beside them: ${pageShown(page)}`).toBeDefined();
      expect(misplaced, `AC1 each rule of a .claude/rules file must carry its file's paths: globs as its scope, or all without them: ${misplaced.join('; ')}`).toEqual([]);
    } finally {
      await stopHub(hub);
    }
  }, 600_000);
});
