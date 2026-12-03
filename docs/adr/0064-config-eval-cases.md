# 0064: config-eval's tool cases

Decisions in `packages/config-eval/src/cases.ts`, `packages/config-eval/src/launcher.ts`, `packages/config-eval/src/recording.ts` and `scripts/config-eval.mjs`, from #1605.

- **The cases run on the eval's agent model.** `cases.ts`, `MODEL`. It is the model `scripts/config-eval.mjs plan` gives the eval's agent.
- **Each case runs five times a side.** `cases.ts`, `REPEATS`. Each pair of runs is one sample of the comparison rule, which can't bound fewer than two.
- **Four runs go at once.** `cases.ts`, `AT_ONCE`. That is as many as the eval's replays run at once.
- **An edit to `tools.ts` outside one tool's schema runs every case.** `cases.ts`, `schemaBlocks` and `edited`. The rest of the file is kept under the empty name, and an edit there, such as to a helper that builds descriptions, may reach any tool.
- **An edit to the skill or to the server's instructions runs every case.** `cases.ts`, `edited`. The skill tells the agent how to use every tool, and every session gets the server's instructions when it connects.
- **A case naming a deep tool the text doesn't list, or a tool by a client's prefix, isn't a case.** `cases.ts`, `invalid`. Such a name is a typo, and a check on it could never fire.
- **A merged case the change deletes or rewrites runs as the merge base has it, a bad case as a guard, and the run can't pass.** `cases.ts`, `runToolCases`. A change can't weaken its own check, and a merged case changes only by a change you approve.
- **A case's agent is Claude Code run as a replayed task runs, with every call and every shell command answered by the case's world.** `launcher.ts`, `caseAgent`, and `recording.ts`, `serve`'s `every`. It runs in an empty folder holding only the side's skill as a project skill, with the deep tools listed as the side describes them. A replay answers only the shell commands that reach the network; a case's scripted world answers them all.
- **A case run where the deep server didn't connect or the skill wasn't listed reads as a run with no result.** `launcher.ts`, `caseAgent`. A run that never had the side's text to read proves nothing.
- **Closing the answering server destroys its tunnels' sockets itself.** `recording.ts`, `serve`'s `tunnels`. A CONNECT tunnel's sockets leave the server's own count, so closing the server alone doesn't end them.
- **`config-eval.mjs cases` refuses in a hosted workflow before anything else.** `scripts/config-eval.mjs`, `cases`. There nothing is read, imported or started.
