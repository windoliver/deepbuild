# 0103: A result an outside judge signed counts only by the project's policy

Status: proposed (#5037), not accepted. An agent drafted it on 2026-12-16 under the owner's overnight delegation and decided nothing the issue leaves to the owner: each line marked **Open** waits on the owner's answer, written in place of the mark. Once the owner accepts, a section of `docs/technical-design.md` states the rule, linked from [How runs become one of five verdicts](../technical-design.md#verdicts), and this note keeps only what the design doesn't say.

## Why

The gate's own checks run in a temporary checkout. This repository's lanes run in the agent's own worktree, started by the agent's session, so a planted wrapper or a stale build there is within the agent's reach. An outside judge, such as Proctor, runs a check from the hashed tree in a fresh environment, under an identity the agent can't use, and signs the result (windoliver/proctor#12, #22). Its plan offers those results to this gate (windoliver/proctor#90). The design says nothing on whether such a result counts. Without a rule, it is an agent carrying a file to the hub: its word, not evidence (invariant 1).

## When a signed result counts

- **It counts as a run of a named check, and only by the project's written policy.** The policy names the judge keys it trusts, the checks each key may sign, what the environment must be (fresh, per windoliver/proctor#23), and that the result is for the exact tree. A result the policy doesn't accept is never read as anyone's word either: it is no run.
- **The policy lives in the protected `.deepbuild/done.yaml`.** Only an approved change edits it, as any change to a check or a definition of done (invariant 3, Protection in [How runs become one of five verdicts](../technical-design.md#verdicts)). An agent can propose a key with `deep_propose`; a person approves it on the trusted path.
- **A check the policy names counts only signed results.** Runs of it in the agent's worktree are uncounted, so a wrapper there can't move its verdict, and a local pass beside a signed fail never reads as "passed and failed". **Open:** whether the gate's own runs in its temporary checkout still count beside signed ones.
- **What the reader checks, each against the record, never the envelope's own claims.** The DSSE signature, by Ed25519 in `node:crypto`, under a key the policy lists; the signed tree equal to the tree hash the record keeps for the claim's commit; the signed check equal to the locked definition's digest; and the environment the policy demands. The fields are the ones windoliver/proctor#22 defines; this note adds none.
- **A result whose signature, tree, check or policy doesn't hold counts as no run of its check.** It is an uncounted run, naming what failed, never a pass and never a failure. The check stays pending, then INCONCLUSIVE once its runs end with fewer clean runs than it needs, by the rules that already stand. No new verdict row is needed.
- **A check the policy names waits for its signed runs only as long as the policy says.** Past that deadline its runs end, so a judge that never answers leaves the check INCONCLUSIVE, never pending for ever. **Open:** the deadline.
- **One signed result is one run.** Its run ID is the judge's, so the same envelope sent twice is one run, and two envelopes with one run ID and different outcomes make the check INVALID, naming the run, as two run records do today.

## How the judge's outcomes map to the five verdicts

Drafted for the owner to decide. A judge's outcome is a run outcome, never a verdict: the gate's rules turn it into one, as for any runner.

| Judge's outcome | Run outcome here | Verdict it leads to | Owner's answer |
|---|---|---|---|
| Signed pass | passed (a clean run) | PASS, if every other rule allows | **Open** |
| Signed fail | failed on the claim's commit | FAIL, with the rerun rules that stand | **Open** |
| The judge's check controls refuse to sign: the check ran nothing, can't fail, or, for a fix, also passes on the base | ran nothing, or, for a fix, a base run that passed | INVALID, naming the check and the judge's reason | **Open** |
| `task_defect`, or a wait for the owner | missing (cause, owner) | BLOCKED (cause, owner, since) | **Open** |
| The judge's infrastructure failed | uncounted | none: its check has no run, pending then INCONCLUSIVE | **Open** |
| `inconclusive` | uncounted | INCONCLUSIVE | **Open** |

- **A refusal counts only signed.** An unsigned refusal or `task_defect` is no run, like any result the policy doesn't accept, so a judge that stays silent can't make a check INVALID or BLOCKED.
- **"A requirement covered at its depth only by the agent's own checks" stays this gate's rule.** A policy may make it stricter, never looser. **Open.**
- **A kept FAIL or INVALID stands.** The judge's attempt budget per claim (windoliver/proctor#14) is its counterpart, and here a signed pass after a signed fail on one tree is "passed and failed", so INCONCLUSIVE, never PASS. **Open.**
- **Precedence is unchanged:** FAIL > INVALID > BLOCKED > INCONCLUSIVE > PASS. **Open.**

## What stays with people

- **A taste call is never marked proven by a signature.** A requirement whose oracle is a person stays pending until that person answers, whatever a judge signed for it.
- **A signature never answers an ask, approves a check or waives a failure.** Those stay decisions on the trusted path (invariants 3 and 4).

## Where it lives

An extension that reads signed results into run outcomes, the way a check runner returns them. The core stays the record, gates, asks and adapters (AGENTS.md). It needs only what the hub already has: `node:crypto`'s Ed25519 over the DSSE envelope's pre-authentication encoding, and the tree hash the record keeps. No signing service, transparency log or new package is needed to accept a result.

## Fixtures that would prove it

Each runs the real reader on a signed fixture and fails a planted reader that skips the step it names.

- **A planted wrapper in the agent's worktree changes no signed verdict.** The worktree holds a wrapper around the test runner that always exits 0, and the judge's signed result for the tree is a fail. The claim is FAIL. A planted reader that counts the worktree's lane run beside the signed one reads INCONCLUSIVE and fails it.
- **A result signed for another tree counts as no run.** A validly signed pass whose tree is the parent commit's leaves the check pending, then INCONCLUSIVE, naming the tree. A planted reader that skips the tree comparison reads PASS and fails it.
- **A result signed by a key the policy doesn't list counts as no run.** A pass signed by a valid Ed25519 key the policy doesn't name leaves the check pending, then INCONCLUSIVE, naming the key. A planted reader that trusts the key the envelope carries reads PASS and fails it.

## Open decisions for the owner

1. Each mapping line in the table above, and the three lines below it.
2. Trust roots: which judge keys the first policy lists, who may propose adding, rotating or revoking one, and whether revoking a key withdraws verdicts its results already made or only refuses new ones.
3. What "fresh environment" must mean for a result to count, beyond what windoliver/proctor#23 lets a policy state.
4. Whether the gate's own temporary-checkout runs of a check the policy names still count beside signed results.
5. How long a check waits for a signed result before its runs end.
6. Whether a judge's hidden checks (windoliver/proctor#13) can count as this design's held-out variants, which today are kept by hash beside the locked definition; until decided, a hidden check the locked definition doesn't name counts for nothing.
