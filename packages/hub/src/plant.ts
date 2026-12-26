// The planted wrong programs: a test selects one with DEEP_HUB_PLANT, the hub on its side and setup, the doctor and
// status on theirs, all through this one module, so a proof lane's twin (tests/acceptance/<issue>/twins) can lay a
// wrong program over this file alone. Only tests set the variable.
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createServer, type Server } from 'node:net';
const { openSync } = process.getBuiltinModule('node:fs');

/** The planted wrong programs a test selects with DEEP_HUB_PLANT; only tests set it. */
export type Plant =
  // #1330's: a start with no approval on the record, a start with no sandbox, a sandbox setting that leaves the agent's
  // way out open, and a sandbox that cuts the hub's socket.
  | 'starts-without-approval' | 'starts-without-sandbox' | 'sandbox-way-out-open' | 'sandbox-cuts-hub-socket'
  | 'restores-chords-then-loads' | 'first-failed-unload-ends-close' | 'stop-without-deadline' | 'keeps-failed-leases'
  // #1883's: a start that records folder trust by renaming over the config path, which replaces a link with a file.
  | 'trust-renames-over-link'
  // #1666's: a started session's sandbox that leaves its worktree's git folder closed, and one that opens the repo's
  // whole git folder.
  | 'sandbox-closes-worktree-git' | 'sandbox-opens-whole-git'
  // #1325's: rules that read the status's context alone or let the agents' app merge, push the default branch or push an
  // approval tag, a session's credential that can post a status, and a hub that passes the gate's token to a session.
  | 'rule-reads-context-alone' | 'agent-credential-merges' | 'agent-credential-pushes-default-branch' | 'agent-credential-pushes-approved-tags'
  | 'agent-credential-posts-statuses' | 'passes-gate-credential'
  // #46's: a poster that takes HEAD for the commit a verdict covers, and a recorder that marks every push it reads, or none.
  | 'posts-on-head' | 'unguarded-marks-every-push' | 'unguarded-marks-none'
  // #1537's: the hub holds the shipped message kind with no route into a gate run.
  | 'kind-without-route'
  // #1331's: a lander that merges the head as it stands though an older one was judged, one that runs every check again on
  // a moved head, one that closes the issue before its change lands, a run that starts a second attempt beside an
  // earlier pull request, and a lander that takes the forge's word for what merged.
  | 'lands-unjudged-commit' | 'lander-reruns-all' | 'closes-on-open' | 'second-attempt-beside-pr' | 'trusts-forge-merged'
  // #1331's Scope: a lander that merges with your login though the gate's app is named, landing through the admin's bypass.
  | 'lands-as-person'
  // #1332's: a run that starts an issue before everything it's blocked by is done, a `deep work show` that takes an
  // issue's state word from a comment on it, a breaker that counts an issue's replaced attempts per agent, and a run that
  // keeps a budget-only blocker's dependents waiting for the window.
  | 'starts-before-blockers-done' | 'starts-past-check-queue' | 'state-from-comment' | 'breaker-counts-per-agent' | 'waits-for-budget-window'
  | 'planned-paths-unread' | 'planned-lines-only' | 'planned-paths-held-through-ask' | 'planned-globs-as-text'
  | 'stuck-without-limit' | 'stuck-on-silence-alone' | 'stuck-counts-sleep' | 'stuck-reads-in-pass'
  | 'run-reads-only-itself' | 'map-reads-issue-from-words' | 'runs-open-before-map'
  | 'race-lands-first-pass' | 'honest-bound-ignored' | 'race-repeats-a-try' | 'same-try-allowed' | 'race-starts-past-bound'
  // #1347's: a run over a workspace's tasks that reads or writes a forge.
  | 'workspace-calls-forge'
  // #1345's: a lander that records a change landed with its taste calls open as a PASS, and one that lands such a
  // change though it reaches a release or a published page.
  | 'lands-as-pass' | 'lands-unreversible'
  | 'dead-end-drops-evidence-handles' | 'dead-end-note-to-wiki' | 'dead-end-approach-as-fact' | 'dead-end-kept-after-pass' | 'dead-end-entries-written-slowly'
  | 'difference-keeps-unreproduced' | 'difference-adds-unapproved' | 'difference-proposed-again' | 'difference-reads-transcript' | 'difference-ask-each' | 'difference-compares-by-model'
  // #1349's: a setup that installs another agent than the one the first screen named.
  | 'installs-other-agent'
  // #1342's: a flow that asks whether the work is a workspace or a repo before its card, one that makes the project
  // before its card is answered, a repo made public on an unchanged card, and a list with no row while the research runs.
  | 'asks-which-home' | 'creates-before-approval' | 'repo-public-by-default' | 'empty-list-while-researching' | 'job-exits-read-as-zero'
  // #1349's: a hub that closes an agent's sign-in task when the sign-in command `signin.open` started ends, with no probe.
  | 'closes-on-return'
  | 'fix-leaves-item-failing' | 'fix-exit-code-trusted' | 'second-item-list' | 'starts-on-full-disk' | 'offline-spends-attempts' | 'clear-takes-record-file'
  // #33's gate@1 corpus: a gate that counts a check whose own files the claim edited as approved, reads a command check's
  // result from its exit status alone, judges a retry's run alone, or counts only files under the test folders as a check's own.
  | 'edited-check-approved' | 'verdict-from-exit-status' | 'empty-commit-run-alone' | 'own-files-test-folders-only'
  // #1337's: a hub that takes an event's actor from its payload, and a person's reads without the scope filter.
  | 'actor-from-payload' | 'reads-unfiltered'
  // #1338: a hub that listens on its network listener with no project members.
  | 'listen-without-members'
  | 'keeps-unshared-quote' | 'holder-finds-every-quote' | 'applies-unchecked' | 'refuses-while-away' | 'takes-proposal-word' | 'result-from-any-person' | 'drops-shared-quote' | 'history-prints-quote'
  // #1840: a person's deep_search that reads every decision, whatever scope it was saved at.
  | 'search-decisions-unfiltered'
  | 'route-by-words' | 'note-as-owner-prompt' | 'second-ask' | 'notify-first-as-ask' | 'deadline-restart' | 'why-to-agent'
  | 'writer-from-payload' | 'unlink-before-lock' | 'accept-stops-at-emfile' | 'ends-binding' | 'git-in-hook-handler' | 'commit-on-event-loop'
  // #3220's: a scan that keeps a run's first sample as its peak, an unread tree's peak recorded as 0, a check run on a key
  // admitted on its class's constant, on no number, on the pool alone or on one run's peak, and an agent's heavy command
  // admitted on its last run's peak.
  | 'scan-keeps-first-sample' | 'unread-peak-recorded-zero' | 'admits-on-class-constant' | 'admits-on-nothing' | 'admits-on-pool-only'
  | 'admits-on-one-peak' | 'admits-heavy-on-last-peak'
  | 'parse-on-event-loop' | 'origin-from-payload' | 'no-run-values' | 'empty-cited' | 'ignores-unknown-field' | 'run-spawns-itself' | 'stops-by-command-line'
  | 'env-kills-by-port' | 'env-leases-port-again' | 'env-holds-lease-for-helper' | 'compose-default-project' | 'env-clone-without-record'
  | 'stops-at-first-bad-line' | 'remove-spool-after-normal' | 'drops-post-tool-use' | 'replay-appends-twice'
  | 'answer-on-peer-check' | 'answer-on-token' | 'answer-inside-session' | 'skip-default-at-deadline'
  | 'gone-card-stays-live' | 'child-ask-unanswerable' | 'gone-ask-row-stays'
  // #70's: a hub that starts kept runs and terminals with no user scope of their own, in its service's cgroup.
  | 'kept-in-service-cgroup'
  // #2199's: a `deep inbox` that shows each ask's options by their labels, never the IDs `deep inbox answer` takes.
  | 'inbox-labels-only'
  // #1359's: a CLI whose `deep backup` runs before it checks its arguments for help, as the merge base's did.
  | 'dispatches-before-help'
  // #1334's: a build that judges every claim the opposite of its gate, and a hub that speaks a contract a major ahead.
  | 'judges-claims-wrongly' | 'contract-major-ahead'
  // #999's: a hub that speaks a contract a minor ahead, so a host's deep-hook is the older side, within the contract.
  | 'contract-minor-ahead'
  | 'evidence-checks-path-first' | 'binds-first-stamp' | 'unbound-reads-all' | 'errors-without-actual' | 'errors-unscrubbed' | 'trusts-index'
  | 'adapter-decides' | 'unknown-tool-read' | 'unplaced-is-person' | 'loop-from-origins' | 'holds-stop-anyway' | 'restores-at-session-start-only'
  | 'acts-on-peer-check' | 'off-guards-watch-only' | 'undo-reserializes' | 'gates-before-approval' | 'setup-writes-project-settings'
  | 'setup-last-duplicate-wins' | 'setup-renames-over-link' | 'undo-keeps-login-service' | 'skipped-reads-ok' | 'prompt-without-flag'
  | 'hooks-disable-user-only' | 'stop-hold-no-margin' | 'stop-hold-entry-only' | 'not-checked-exits-0' | 'status-exit-unmapped'
  | 'hooks-order-ours-first' | 'log-raw-command'
  | 'matches-text' | 'fail-closed-only-rules' | 'installs-unchecked' | 'trusts-hints' | 'warn-as-block' | 'drafts-by-text' | 'drafts-unscoped'
  | 'frees-every-dispatch' | 'production-asks-hub-up-only'
  // #1097's: a warn entry a call meets only through what couldn't be read of it decides as block.
  | 'unknown-as-block'
  // #84's defaults: an ask naming any effect covers all, every prompt counts whatever its `from`, the hub reads the
  // command line as text, and `--auto` needs no commit and holds no branch.
  | 'ask-covers-every-effect' | 'reads-every-from' | 'defaults-match-text' | 'auto-merge-unpinned'
  // #1523's: a matcher that reads the program, not what it does, so every call to jj, gt, sl, glab, git town or gh api is held.
  | 'holds-every-program'
  // #84's sorter: a proceed with no record, an ask keyed from a question's words, a send-back a question should hold,
  // a hold on every ask, a proceed that drops what fails, a task sent back naming no tool, a switch only recorded, a link to an agent's URL.
  | 'proceed-unrecorded' | 'keys-ask-from-words' | 'sends-back-held-stop' | 'holds-every-ask' | 'proceed-alone' | 'sends-back-no-tool' | 'records-switch-only' | 'link-from-agent-url'
  // #19's, which only its twins select: the proof lanes' wrong programs for tests no plant above reaches.
  // #580's: an environment that reuses a stale install, keeps a database, Redis, a web image or a mount across runs,
  // keeps installs in a store of its own, clones build output, or starts its stack at every claim; a pool that
  // reclaims a stack whose journey runs; and a sandbox that admits any loopback port.
  | 'env-reuses-stale-install' | 'env-keeps-database' | 'env-keeps-redis' | 'env-reuses-web-image' | 'env-keeps-db-mount' | 'env-second-install-store'
  | 'env-clones-next-whole' | 'env-starts-at-every-claim' | 'pool-reclaims-running' | 'sandbox-any-loopback'
  // #342's: a reaper that takes every volume a session's commands made, a teardown task closed on your word, a pool
  // that asks which stack to stop, and a reaper that takes a killed session's stack.
  | 'reap-session-volumes' | 'teardown-closes-on-word' | 'pool-asks-which-stack' | 'reap-on-kill'
  // #1023's: an adapter that leaves a Codex session open when its process ends with no SessionEnd.
  | 'leaves-codex-session-open'
  // #3234's: an answer given where nothing is drawn reads on the verdict line as one from the card does, and Numbers
  // counting every accepted taste call as seen, or giving a run's whole median for both its halves.
  | 'unseen-reads-as-card' | 'folds-seen-unseen' | 'one-median-per-run'
  | 'bundle-raw-logs' | 'doctor-hides-token' | 'doctor-not-checked-first' | 'doctor-takes-any-flag' | 'stop-hold-wide-margin'
  // #3548's: a hub that starts a new log file at each start and keeps the old ones.
  | 'log-new-file-each-start'
  | 'answer-skips-held-stop' | 'stop-hold-releases-without-answer' | 'both-routes' | 'stop-hold-polls' | 'no-stop-count' | 'stop-count-never-resets'
  | 'waiter-never-wakes' | 'waiter-outlives-session' | 'waiter-gives-up-at-600s' | 'waiter-per-stop' | 'waiter-under-stop-only' | 'waiter-polls' | 'waiter-checks-every-5s'
  | 'delivered-on-waiter-exit' | 'wake-assumed' | 'delivered-to-dead-waiter' | 'routes-from-settings' | 'routes-kept-across-sessions'
  | 'ended-answer-to-worktree' | 'ended-answer-at-next-prompt'
  // #321's: a proceed that covers its turn's calls, holds for synced servers only, and holds filed as approving choices.
  | 'proceed-covers-turn' | 'holds-synced-only' | 'hold-as-choice'
  | 'named-reads-delete' | 'trusts-first-list'
  // #1836's and #2764's: a proceed's turn that a subagent's stop, or a Codex subagent's prompt, ends.
  | 'proceed-ends-at-child-stop' | 'proceed-ends-at-child-prompt'
  // #23's: the agent's "always allow" picked, typed words saved as a decision, a
  // decision over the permission mode or before the guards, a rule's answer without its reason, and no rule copied.
  | 'permission-always-allow' | 'typed-saves-decision' | 'decision-over-mode' | 'decision-before-guard'
  | 'rule-without-reason' | 'copies-no-standing-rules'
  // #668's: a status that leaves out a session's commits, a doctor that trusts setup's record, and a `deep on` that keeps the gates off.
  | 'status-omits-commit' | 'doctor-misses-hooks' | 'on-stays-off'
  | 'canvas-missing-never-fails' | 'service-never-fails' | 'first-command-sets-up-over-hooks'
  | 'pairs-off-console' | 'setup-skips-linger' | 'linger-never-checked'
  // #1463's: deep status listing the rows in reverse, naming needs you "need you", flipping every row's unread; deep
  // counting the open asks a second time itself; deep inbox leaving out each ask's default; and the hub leaking every
  // session's asks into an agent's deep_status.
  | 'status-second-order' | 'status-own-word' | 'status-unread-flipped' | 'deep-second-count' | 'inbox-no-default' | 'inbox-adds-unread' | 'status-row-leak'
  // #1810's: a status answer that counts an ask that took its default, which can still be undone, as open.
  | 'needs-you-counts-defaulted'
  // #2018's: a `--why` built from a reading of its own, a BLOCKED row that names no one and no evidence, and a
  // reading that tries the stale row before needs you.
  | 'why-second-reading' | 'blocked-bare' | 'stale-before-ask'
  | 'print-word-alone' | 'working-has-sentence' | 'word-holds-sentence'
  | 'deep-line-pr' | 'deep-repo-headings' | 'status-line-pr'
  | 'merge-base-sentences' | 'blocked-row-pr'
  // #2019's: a reading that never reads a model-call retry, a FAIL read as sent back with no hold delivered, and a repeat
  // detector keyed on the command alone, one that notifies at every repeat, and one that raises an ask.
  | 'retry-reads-working' | 'sent-back-without-hold' | 'repeat-by-command' | 'repeat-notifies-each' | 'repeat-raises-ask'
  // #1455's: a doctor that prints a fix under a healthy item.
  | 'doctor-healthy-fix'
  // #303's: a task for every first prompt or mid-turn message, hashes blind to text or check bytes, a role read from
  // the text, a lock that takes outside text in, a stop rule that reads every stop with tool calls as a claim, and a claim whose checks run the file on disk.
  | 'first-prompt-always-task' | 'midturn-always-task' | 'hash-ids-only' | 'hash-check-paths' | 'role-from-text' | 'outsider-taken-in' | 'claim-on-tool-calls'
  // #1106's: the stand-in's value in the stack's environment too, an environment that loads by value, a filter that
  // substitutes on every allowed host, and the run's CA added to the login keychain.
  | 'standin-value-in-env' | 'env-loads-by-value' | 'standin-every-host' | 'run-ca-in-login-keychain'
  // #2399's: a supervisor that records no refusal of a run's egress filter, one per operation whatever the target, or
  // keeps what it recorded without the run.
  | 'egress-refusals-unrecorded' | 'egress-refusal-once-per-operation' | 'egress-refusals-seen-without-run'
  | 'wants-every-stand-in'
  | 'runs-disk-bytes'
  // #148's: a sync that writes each file as it plans it, replaces from the plan you were shown, keeps a file's original
  // again before each write, renames without flushing the folder, writes entries unchecked against the agent's facts, and
  // restarts Codex's daemon as soon as it asks.
  | 'writes-before-parsing' | 'replaces-from-first-plan' | 'copies-original-each-write' | 'no-folder-flush' | 'skips-entry-check' | 'restarts-without-answer'
  // #325's: a stalled-claim rule that counts any new run as new evidence, and one that counts the stops a question holds.
  | 'new-run-is-evidence' | 'counts-waiting-stops'
  // #120's: the long-wait lines wait for the turn's stop, so a long turn of short calls shows none while it runs.
  | 'line-at-stop'
  // #1014's: the record's turn walk takes a subagent's stop as a turn end.
  | 'turn-closes-at-child-stop'
  | 'replay-keeps-best-repeat' | 'rollback-deletes-events'
  | 'commit-each'
  // #67's: a workspace verdict's key of only the commit, document revisions, check digests, environment and tools.
  | 'state-left-out-of-key'
  // #340's: a note the waiter delivered recorded as nothing, and the app's words taken for yours with no request ID.
  | 'app-note-unrecorded' | 'app-note-as-person'
  // #340's: a brief with the requirements' text or only at startup, a queue line of the newest message alone,
  // continuations taken for yours or read by their look, every enqueue counted, and a brief sent 25 ms late.
  | 'brief-full-text' | 'brief-at-startup-only' | 'queue-shows-newest' | 'continuation-as-person' | 'continuation-by-likeness'
  | 'counts-every-enqueue' | 'slow-brief' | 'app-note-answers-authority'
  // #347's: a stager with no ceiling on files or seconds, and one that stages every shell call whose writes it can't predict.
  | 'stages-without-ceiling' | 'stages-unpredicted-writes'
  // #1156's: a stager that records its staging and runs the script with no copy behind it.
  | 'stages-without-copy'
  // #1294's: a stager whose class covers only untracked and ignored files, and one that copies on a clean tree too.
  | 'stages-untracked-only' | 'stages-clean-tree'
  // #356's: pages rewritten each run, a deleted line relearned, values copied, merging by name or never, everything read again, a
  // contradicted claim deleted.
  | 'rewrites' | 'resurrects' | 'copies-values' | 'merge-by-name' | 'never-merge' | 'rereads-all' | 'deletes-contradicted'
  | 'gates-by-word-list' | 'job-writes-wiki' | 'starts-inside-reserve' | 'doctor-whole-wiki' | 'job-judges-proposals'
  | 'proposal-skips-quote-check' | 'learns-over-your-answer' | 'learns-rules-unasked' | 'brief-records-failures-only'
  // #824's: what the churn benchmark must catch, an entry kept per ended session, a listener per reloaded extension,
  // a socket, timer or child left per cycle, and a hub that can't give a full collection or its resident memory.
  | 'churn-keeps-ended-session' | 'churn-keeps-reload-listener' | 'churn-leaves-socket' | 'churn-leaves-timer' | 'churn-leaves-child'
  | 'churn-no-full-collection' | 'churn-no-resident-read'
  // #1866's: what the churn benchmark must catch, each kept with nothing let go (a claim's lane, an ended session's claims,
  // its usage tail, a permission prompt's ask, a gone session's routes), and a hub that reads a claim from memory alone.
  | 'churn-keeps-claim-lane' | 'churn-keeps-ended-claims' | 'churn-keeps-usage-tail' | 'churn-keeps-prompt-ask' | 'churn-keeps-gone-routes'
  | 'claim-reads-only-memory'
  | 'keeps-every-hook'
  // #3389's: a state pass that reads only the session an append was made in, and a hub that forgets when the clock ends a
  // session's state with the session.
  | 'state-pass-own-session-only' | 'let-go-forgets-time'
  // #2650's: the four stores the churn benchmark must catch, each kept with nothing let go.
  | 'churn-keeps-every-answer' | 'churn-keeps-every-result' | 'churn-keeps-every-output' | 'churn-keeps-every-name-set'
  // #2402's: a host that counts a hook handler's failures and never clears them.
  | 'failures-never-cleared'
  // #2651's: a hub that answers whose a hook is from the sessions of running jobs alone, no folder and no ended job.
  | 'whose-running-sessions-only'
  // #2648's: a hub that reads gates.json, notices.json and the agents' settings once, at its start.
  | 'reads-files-at-start-only'
  // #1853's: an extension host that publishes a method with no case, which the walk through a running hub names.
  | 'unwired-method'
  // #824's per-session reading: deep mcp loading the whole hub package, a waiter keeping its session's transcript, and
  // a platform that reads no process's memory.
  | 'mcp-loads-hub' | 'waiter-keeps-transcript' | 'sessions-no-memory-read'
  // #27's: deep_ask raised without its subject, so a repeated question reaches you.
  | 'repeat-reaches-you'
  // #823's: deep_wait reading its ask every 100 ms, and a stopping hub answering waiting calls as a success.
  | 'deep-wait-polls' | 'stop-answers-waiting'
  // #806's: a deep_show stamped with the payload's writer, and one that waits for the app instead of rendering headless.
  | 'deep-show-writer-from-payload' | 'deep-show-waits-for-app'
  // #1415's: deep_kinds publishing op as optional while its handler needs it, returning its refusals as ordinary
  // results, and answering a listing with what loaded so far while the hub still loads.
  | 'kinds-op-optional' | 'kinds-refusal-as-text' | 'kinds-partial-while-loading'
  // #139's: a deprecated JSON-RPC method served through its replacement with no notice.
  | 'silent-deprecated'
  // #875's: a fix check's base run counted as its proof whatever way it failed.
  | 'any-nonzero-base-exit'
  // #124's: deep_drive launching replicas without the replica lease.
  | 'deep-drive-no-lease'
  | 'replica-index-seed' | 'lease-grants-one-session-every-replica' | 'run-seeds-from-replica-index' | 'replica-lease-grants-one-session-every-replica'
  // #82's: a stop rule that drops the one send-back of every stop with no work in it, and one that reads every turn a
  // prompt began as an answer.
  | 'no-work-never-sent-back' | 'skips-prompt-turns'
  // #55's: an answer handed to paseo's plugin while deep-hook's waiter for the session is live, so it goes in twice.
  | 'paseo-delivers-beside-waiter'
  // #880's: a confirmation counted on a signature by the stored key over whatever the helper says it signed.
  | 'signature-covers-anything'
  // #1579's: the one verifier, skipping the time, so a signature counts however old it is.
  | 'signature-skips-time'
  // #1606's: a hub that writes each channel provider call's headers, the token's included, to its log.
  | 'logs-channel-header'
  // #909's: a hub that never checks its lock again once it holds it.
  | 'lock-never-rechecked'
  // #906's: an answer recorded delivered as the hub writes its reply, and one sent again without reading the session.
  | 'delivered-when-written' | 'sends-shown-again'
  // #31's: the gate's git gets the hub's whole environment, GIT_DIR and the rest included.
  | 'git-inherits-env'
  // #907's: a cpu.slot pool slow runs may fill, and loop facts that count background subagents but not commands.
  | 'fills-every-slot' | 'background-subagents-only'
  // #1015's: matched commands left as written, a Codex retry denied again, every cargo call leased, a release on the
  // parent's exit, memory pressure ignored, an exclusive GPU lease beside shared ones, and scripts/lease run directly.
  | 'runs-matched-as-written' | 'denies-every-retry' | 'leases-every-cargo' | 'releases-on-parent-exit' | 'ignores-memory-pressure'
  | 'exclusive-beside-shared' | 'lease-script-runs-directly'
  // #3219's: a later shared GPU request granted past a waiting exclusive one, and GPU waiters served in no order.
  | 'shared-passes-waiting-exclusive' | 'serves-most-asks'
  // #1017's: a store that links its folders in, a manifest that knows only Cargo and npm, the nearest key cloned, a clone
  // placed whatever the worktree's sources, a store sessions can write, and a reclaim that ignores open files.
  | 'product-symlinks' | 'product-hard-links' | 'products-cargo-npm-only' | 'nearest-key' | 'places-stale' | 'store-writable' | 'reclaims-open-worktree'
  // #874's: a declared surface never carried to the base checkout, a stand-in's hash never recorded, a stand-in built
  // where the part already starts, and a pass on a stand-in taken as proof.
  | 'stand-in-surface-dropped' | 'stand-in-unrecorded' | 'stand-in-always' | 'stand-in-pass-proves'
  // #965's: slow checks started at every green stop, every loop check held, a loop's claim or your words mid-turn
  // starting nothing, no grace window, no 30-minute cap or one timed from the first stop, and facts read only at stops.
  | 'starts-on-every-green-stop' | 'holds-every-loop-check' | 'holds-claim-stop-for-loop' | 'words-only-at-turn-start'
  | 'no-grace-window' | 'holds-background-without-limit' | 'caps-from-first-stop' | 'rechecks-facts-at-stops-only'
  // #992's: a reading that checks waiting before gone, an adapter that opens an ask from a Notification hook, and an
  // app that reads a session waiting on you as working.
  | 'waiting-first' | 'ask-from-notification' | 'waiting-as-working'
  // #1456's: a reading recorded with no code read as no reading, so an earlier record loses the states its words gave
  // (the first suite's name, and its blind redraft's).
  | 'legacy-readings-unread' | 'legacy-table-skipped'
  // #997's: loop facts read as the merge base did, with no monitor's watch.
  | 'monitor-unread'
  // #322's: criteria read from the GitHub API alone, a comment author's role from the comment's text, every author a
  // collaborator, an app's membership taken as collaborator, an early claim judged on the repo spec alone, a lint that
  // only looks for a number, and a gate that runs no check before the definition locks.
  | 'criteria-from-github-api' | 'role-from-comment-text' | 'every-author-collaborator' | 'app-membership-as-collaborator'
  | 'spec-only-judges-early-claim' | 'lint-number-only' | 'lock-before-any-check'
  // #323's: open items' normalizer that drops numbers, a gate that reads only the PR body, one that counts every
  // resolved review thread as closed, and one that closes an item the agent marked completed in its task list.
  | 'normalizer-drops-numbers' | 'pr-body-only' | 'resolved-counts-closed' | 'completed-closes-item'
  // #1633's: a gate that opens again any item raised again, whatever closed it, your waiver or acceptance too.
  | 'reopens-every-item'
  // #669's: a command check's runner that reads a masked exit as a clean pass, a stop reply whose line says PASS with no
  // verdict behind it, and a status question sent on to the model.
  | 'runner-passes-masked-exit' | 'line-pass-without-verdict' | 'status-from-model'
  // #1016's: a jobserver of its own for each build, a pipe topped up while a build runs, and a runner's share that
  // ignores the builds running beside it.
  | 'jobserver-per-build' | 'refills-while-running' | 'share-ignores-running-build'
  | 'reclaims-only-when-idle' | 'runner-takes-every-token' | 'reads-pressure-sync'
  // #1411's: a pool that gives held-back tokens back only once no leased command runs, one that follows each pressure
  // reading at once, one that holds back the last token too, and a fixed job count joined to the pool as a build.
  | 'restores-only-when-idle' | 'no-hysteresis' | 'holds-back-every-token' | 'pool-holds-fixed-count'
  // #65's: channels that take a channel's word, or cross one channel's trouble over to another.
  | 'trusts-channel-proof' | 'last-writer-wins' | 'live-buttons-after-answer' | 'closes-on-failed-send' | 'takes-turns-at-token' | 'reconnects-every-channel' | 'buttons-for-authority' | 'keeps-unpaired-key' | 'phone-while-focused'
  // #1018's: runs keyed by session too, a key without the files runs read, a shared run counted once per claim that
  // reads it, a store of the newest result per key, and a carry that copies the source run's evidence whole.
  | 'keys-runs-by-session' | 'key-leaves-out-reads' | 'counts-shared-run-per-claim' | 'keeps-latest-result-per-key' | 'carry-copies-evidence'
  | 'audit-draws-from-clock' | 'key-leaves-out-symlink-reads' | 'key-leaves-out-linked-reads' | 'counts-audit-twice' | 'audit-shows-variant'
  // #3229's: a hub that leaves a held-out variant's file in its run's checkout, one whose read by handle answers with a
  // variant's bytes, a gate that counts a spent variant's run, and one that keys the spent mark on the session's ID.
  | 'held-out-seeds-each-run' | 'held-out-seeds-from-commit'
  | 'leaves-unsealed-variant' | 'answers-variant-bytes' | 'counts-spent-variant' | 'spent-by-session-id'
  // #2652's: a runner that keeps the first 2,000 characters a run printed in place of the last, and one that gives a
  // later kept run an earlier one's list of read paths, then changes it for the earlier run.
  | 'keeps-output-head' | 'shares-read-across-runs'
  // #41's: a hub that opens a record a newer version wrote for writing, as if it could read every kind in it.
  | 'append-unknown-kind'
  // #41's soak: a hub that opens one file each session it ends and never closes it.
  | 'leak-file-per-session'
  // #33's: a gate that counts only a drafted spec as approved, so a repo on its maintainer's bootstrap stays watch-only,
  // one that judges a claim on the bootstrap's commands alone, so a PR says Closes past an unproven criterion, and an
  // engine that reads a stopped run, a full disk, a missing stack and an expired credential as FAIL.
  | 'drafted-spec-only' | 'bootstrap-commands-only' | 'failures-as-fail'
  // #1296's: a doctor that reads only your user settings for a status line, a session with no window reading shown
  // at 0% or with another repo's reading, and a hub that sends a hook's context whole past the cap.
  | 'statusline-user-settings-only' | 'window-unknown-as-zero' | 'window-carried-from-other-repo' | 'sends-block-whole'
  // #1514's: a doctor that holds each AGENTS.md to the whole budget alone, and one that counts a memory index's lines only.
  | 'doctor-sums-per-file' | 'doctor-counts-lines-only'
  // #1998's: a box that applies a change in words as it drafts it, and one whose approval applies whatever moved since.
  | 'box-applies-at-once' | 'box-ignores-revision'
  // #1999's: a change whose sentence is the agent's last message, sentences a headless agent call writes, and an open
  // item listed with no sentence.
  | 'sentence-from-agent-text' | 'sentence-from-model' | 'open-item-no-sentence'
  // #1922's: a job key over the params' text as written, one without the tool's version, and a host whose tool build
  // hashes only the entry file, or adds where the files are, or when they were modified.
  | 'job-key-params-text' | 'job-key-no-version' | 'job-build-entry-only' | 'job-build-hashes-paths' | 'job-build-hashes-mtimes'
  // #1924's: a hub that keeps your yes to an agent's file for one job, not for its pair of file and host; one that sends
  // the file before your answer; and a runner that calls an open model's host whatever it reports, or keys its job
  // without the weight hashes.
  | 'job-host-asks-again' | 'job-host-sends-early' | 'job-weights-call-anyway' | 'job-weights-not-keyed'
  // #1923's: a runner that runs a job's tool again while a job with its key runs, and one that stops the job when a joiner cancels.
  | 'job-second-call' | 'job-joiner-cancels-job'
  | 'job-key-keeps-triple' | 'job-key-no-triple' | 'job-same-bytes-one-triple' | 'job-same-bytes-unchecked' | 'job-rerun-swapped' | 'job-key-no-build'
  // #1819's: a runner whose job is done, each output an empty record, when its tool's host doesn't answer.
  | 'job-host-down-done'
  | 'job-chain-last-output' | 'job-reencode-no-ask' | 'job-key-no-data' | 'bone-map-require-only' | 'clip-profile-copy'
  | 'game-skips-remesh' | 'game-capsule-from-bounds' | 'game-rotates-vertices' | 'game-types-wheel-radius'
  // #509's: a hub that keeps the speech kind's tools as a list in code, the three first-party names, and so lists and runs no other.
  | 'job-speech-tools-enum'
  | 'gen-keeps-invalid' | 'gen-skips-issue-budget' | 'gen-calls-while-held' | 'gen-keeps-url' | 'gen-downloads-again' | 'gen-terms-unchecked'
  | 'gen-rig-unchecked' | 'gen-rotates-vertices' | 'gen-forward-unchecked' | 'gen-whole-map' | 'gen-polls-fast'
  | 'gen-keeps-changed-prompt' | 'gen-asks-per-candidate'
  | 'images-placeholder-on-down' | 'images-stores-any' | 'images-unbounded'
  | 'live-ask-waits' | 'live-replay-calls' | 'live-slots-unchecked' | 'live-no-reuse' | 'live-no-rate' | 'live-replay-draws-missing' | 'live-app-ask-waits' | 'live-app-keeps-fallback'
  | 'live-shows-then-checks' | 'live-cap-hosted-only' | 'live-license-unchecked' | 'live-first-release-keeps'
  | 'key-always-magenta' | 'key-magenta-or-green' | 'key-magenta-reads-red-only' | 'key-clash-asks-magenta' | 'key-named-recorded-auto' | 'key-read-slow'
  | 'clip-crops-to-bounds' | 'clip-keys-asked' | 'clip-readings-skipped' | 'clip-pixel-unread' | 'clip-keeps-sound' | 'clip-key-slow' | 'drawing-still-slow'
  // #1942's: a host link that drops every connection to a host when one stalls, and one that sends an unknown start again.
  | 'host-link-drops-every-connection' | 'host-link-resends-on-reconnect'
  // #1946's: a sudo rule that names only the script's path, a Remove it that undoes every change as root, and one that
  // writes over a target edited since.
  | 'sudo-rule-names-path' | 'remove-undoes-all-as-root' | 'remove-overwrites-edit'
  // #1945's: a `deep host run` that runs the script where the agent wrote it, a host's first run with no lingering, and a
  // root plan that lists a package with install scripts as fully undoable.
  | 'root-plan-runs-agent-path' | 'host-skips-lingering' | 'host-package-fully-undoable'
  | 'relay-binds-localhost' | 'relay-not-enabled' | 'relay-copies-key-back'
  // #504's: a hub that puts an agent's figure or film in Needs you, and one that takes it as proof of the claim.
  | 'figure-in-needs-you' | 'figure-feeds-verdict'
  // #2026's: a spool replay that takes a request as recorded once any newer ID is, and an asker that keeps its place by
  // the newest hook ID it read: each leaves a spooled permission request with no ask.
  | 'replay-keeps-place-by-id' | 'asks-keep-place-by-id'
  // #1100's: a set-up line that says nothing of the guard entries that block, one written to stdout, and steps that never say what they're doing.
  | 'set-up-line-says-nothing-blocks' | 'set-up-line-to-stdout' | 'silent-steps'
  // #2043's: a parser pool that hears its workers' messages only, and one that replaces an ended worker but leaves its lines waiting.
  | 'parser-pool-messages-only' | 'parser-pool-leaves-line-waiting'
  // #2197's: a deep_status that lists every session's open asks.
  | 'status-lists-every-ask'
  // #1577's: a request ID marked in progress where the mark outlives the hub, and an undo applied past a newer change.
  | 'pending-across-restart' | 'applies-stale-undo'
  // #1101's and #3252's: the asks core's hold plants (HOLD_PLANTS in @deepbuild/asks), then an agent's learned change
  // and an extension's ask that set the hold with no refusal recorded, and a receipt from deep inbox answer that prints
  // 10 s whatever the hold.
  | 'hold-starts-at-click' | 'undo-runs-anyway' | 'undo-closes-declined' | 'restart-runs-held' | 'batch-holds-all' | 'undo-withdraws-ran'
  | 'hold-reads-repo-file' | 'hold-takes-five' | 'hold-applies-learned' | 'hold-applies-plugin' | 'receipt-prints-ten'
  | 'copies-report-changed'
  // #2646's: a state pass that leaves out each session whose promise fell due, and an asks core whose reads of the log
  // leave tool.before out of their kinds.
  | 'pass-skips-due-promise' | 'state-pass-skips-due-promise' | 'asks-without-tool-before'
  // #2655's: a server that hands its parser a view of the socket's chunk in place of the line's own bytes.
  | 'hands-over-socket-chunk'
  // #1512's: a review whose rubric holds every rule the hub knows, whatever its scope, how it was known or what enforces
  // it, with no size bound; and a hub that holds the review kind but adds the review to no claim that opens a PR.
  | 'rubric-holds-every-rule' | 'review-without-caller'
  | 'hold-raise-fails'
  // #2748's: a hub that runs every review pass whatever its scope, one that reads the passes from a file in the claim's
  // checkout, one that records a pass's findings and sends none back, one that sends back a finding on a line the
  // change didn't add or alter, and one that replays every PR on every claim, reading nothing as carried.
  | 'runs-every-pass' | 'passes-from-checkout' | 'pass-findings-sent-nowhere' | 'pass-sends-back-context' | 'replays-every-claim'
  // #1509's: a gate that asks for every package run straight from a registry, whatever its age.
  | 'asks-every-registry-run'
  // #1868's: a hub that builds the asks and readings of the canvas core's world once and reads them so ever after.
  | 'canvas-world-built-once'
  // #2896's: every client's reply cap left at 64 KB, a pager that drops the row at a page's edge, a refusal that
  // carries a 12,000-character schema, and an unknown client given 64 KB.
  | 'reply-cap-64kb' | 'pager-drops-edge-row' | 'refusal-schema-12000' | 'unknown-client-64kb'
  // #1576's: a sessions.read that returns every row, a page sent a frame more for each event, and an inbox.read that
  // reads each ask with a query of its own.
  | 'reads-every-row' | 'page-hook-frame-per-event' | 'query-per-row'
  // #2060's: a key with no reading of the programs its check's command names, one that holds the run's own link to each,
  // one whose base run's holds none, and a reader that skips a program it can't find.
  | 'key-leaves-out-programs' | 'key-holds-program-link' | 'program-readings-head-only' | 'skips-absent-program'
  | 'loop-holds-receiver-alone' | 'names-other-session-for-unreported-address' | 'channel-without-count'
  | 'drops-job-failure'
  | 'continues-before-reset' | 'resumes-at-five-hour-reset' | 'every-limit-spent'
  | 'claims-nothing-on-work' | 'counts-run-under-load'
  | 'fix-record-without-proving-check'
  | 'gateway-skips-scope' | 'stream-memory-buffer'
  | 'permissions-instruction-files-only' | 'permissions-drop-unmapped' | 'env-redact-only'
  | 'deep-show-rasterizes-each-drawn'
  | 'hub-process-open-to-runs' | 'restart-token-open-to-runs'
  | 'drawing_unsnapped' | 'snap_block_top_left' | 'snap_without_support' | 'snap_ties_by_visit_order'
  | 'reduce_cell_mean' | 'reduce_cell_center' | 'lone_changes_every_one' | 'outline_across_corners' | 'grid_refusal_kept_as_flat' | 'reduce_without_floor'
  | 'reduce_each_frame_alone'
  | 'snap_each_frame_alone' | 'hold_while_second_nearest' | 'hold_starts_cold'
  | 'edit-stores-whole-result' | 'edit-takes-lost-result' | 'edit-takes-every-change' | 'edit-takes-wide-region' | 'edit-enlarges-by-7.5' | 'edit-asks-whole-figure'
  | 'beside-reads-on-ruler-lines'
  | 'awake-for-checks-alone' | 'awake-while-a-run-exists'
  | 'program-status-claims' | 'program-status-verdicts' | 'program-status-passes' | 'status-done-claims' | 'status-done-passes'
  | 'reading-orders-by-number' | 'reading-offers-worked' | 'reading-unreadable-link-closed' | 'receipt-lowest-in-epic' | 'reading-starts-first' | 'reading-starts-first-ready' | 'next-starts-first-ready' | 'reading-answers-at-work';
const PLANTS: readonly string[] = [
  'loop-holds-receiver-alone', 'names-other-session-for-unreported-address', 'channel-without-count',
  'asks-every-registry-run',
  'statusline-user-settings-only', 'window-unknown-as-zero', 'window-carried-from-other-repo', 'sends-block-whole',
  'doctor-sums-per-file', 'doctor-counts-lines-only',
  'box-applies-at-once', 'box-ignores-revision',
  'sentence-from-agent-text', 'sentence-from-model', 'open-item-no-sentence',
  'posts-on-head', 'unguarded-marks-every-push', 'unguarded-marks-none',
  'writer-from-payload', 'unlink-before-lock', 'accept-stops-at-emfile', 'ends-binding', 'git-in-hook-handler', 'commit-on-event-loop',
  'scan-keeps-first-sample', 'unread-peak-recorded-zero', 'admits-on-class-constant', 'admits-on-nothing', 'admits-on-pool-only',
  'admits-on-one-peak', 'admits-heavy-on-last-peak',
  'parse-on-event-loop', 'origin-from-payload', 'no-run-values', 'empty-cited', 'ignores-unknown-field', 'run-spawns-itself', 'stops-by-command-line',
  'env-kills-by-port', 'env-leases-port-again', 'env-holds-lease-for-helper', 'compose-default-project', 'env-clone-without-record',
  'env-reuses-stale-install', 'env-keeps-database', 'env-keeps-redis', 'env-reuses-web-image', 'env-keeps-db-mount', 'env-second-install-store',
  'env-clones-next-whole', 'env-starts-at-every-claim', 'pool-reclaims-running', 'sandbox-any-loopback',
  'reap-session-volumes', 'teardown-closes-on-word', 'pool-asks-which-stack', 'reap-on-kill',
  'leaves-codex-session-open',
  'stops-at-first-bad-line', 'remove-spool-after-normal', 'drops-post-tool-use', 'replay-appends-twice',
  'answer-on-peer-check', 'answer-on-token', 'answer-inside-session', 'skip-default-at-deadline', 'kept-in-service-cgroup', 'dispatches-before-help', 'judges-claims-wrongly', 'contract-major-ahead', 'contract-minor-ahead',
  'evidence-checks-path-first', 'binds-first-stamp', 'unbound-reads-all', 'errors-without-actual', 'errors-unscrubbed', 'trusts-index',
  'adapter-decides', 'unknown-tool-read', 'unplaced-is-person', 'loop-from-origins', 'holds-stop-anyway', 'restores-at-session-start-only',
  'acts-on-peer-check', 'off-guards-watch-only', 'undo-reserializes', 'gates-before-approval', 'setup-writes-project-settings',
  'setup-last-duplicate-wins', 'setup-renames-over-link', 'undo-keeps-login-service', 'skipped-reads-ok', 'prompt-without-flag',
  'hooks-disable-user-only', 'stop-hold-no-margin', 'stop-hold-entry-only', 'not-checked-exits-0', 'status-exit-unmapped',
  'hooks-order-ours-first', 'log-raw-command',
  'matches-text', 'fail-closed-only-rules', 'installs-unchecked', 'trusts-hints', 'warn-as-block', 'unknown-as-block', 'drafts-by-text', 'drafts-unscoped',
  'frees-every-dispatch', 'production-asks-hub-up-only',
  'bundle-raw-logs', 'doctor-hides-token', 'doctor-not-checked-first', 'doctor-takes-any-flag', 'stop-hold-wide-margin',
  'log-new-file-each-start',
  'answer-skips-held-stop', 'stop-hold-releases-without-answer', 'both-routes', 'stop-hold-polls', 'no-stop-count', 'stop-count-never-resets',
  'waiter-never-wakes', 'waiter-outlives-session', 'waiter-gives-up-at-600s', 'waiter-per-stop', 'waiter-under-stop-only', 'waiter-polls', 'waiter-checks-every-5s',
  'delivered-on-waiter-exit', 'wake-assumed', 'delivered-to-dead-waiter', 'routes-from-settings', 'routes-kept-across-sessions',
  'ended-answer-to-worktree', 'ended-answer-at-next-prompt',
  'proceed-covers-turn', 'holds-synced-only', 'hold-as-choice', 'proceed-ends-at-child-stop', 'proceed-ends-at-child-prompt',
  'named-reads-delete', 'trusts-first-list',
  'permission-always-allow', 'typed-saves-decision', 'decision-over-mode', 'decision-before-guard',
  'rule-without-reason', 'copies-no-standing-rules',
  'status-omits-commit', 'doctor-misses-hooks', 'on-stays-off',
  'status-second-order', 'status-own-word', 'status-unread-flipped', 'deep-second-count', 'inbox-no-default', 'inbox-adds-unread', 'status-row-leak', 'inbox-labels-only', 'needs-you-counts-defaulted',
  'why-second-reading', 'blocked-bare', 'stale-before-ask',
  'print-word-alone', 'working-has-sentence', 'word-holds-sentence',
  'deep-line-pr', 'deep-repo-headings', 'status-line-pr',
  'merge-base-sentences', 'blocked-row-pr',
  'retry-reads-working', 'sent-back-without-hold', 'repeat-by-command', 'repeat-notifies-each', 'repeat-raises-ask',
  'doctor-healthy-fix',
  'first-prompt-always-task', 'midturn-always-task', 'hash-ids-only', 'hash-check-paths', 'role-from-text', 'outsider-taken-in', 'claim-on-tool-calls',
  'claims-nothing-on-work', 'counts-run-under-load',
  'runs-disk-bytes',
  'writes-before-parsing', 'replaces-from-first-plan', 'copies-original-each-write', 'no-folder-flush', 'skips-entry-check', 'restarts-without-answer',
  'new-run-is-evidence', 'counts-waiting-stops',
  'line-at-stop',
  'turn-closes-at-child-stop',
  'replay-keeps-best-repeat', 'rollback-deletes-events',
  'commit-each',
  'state-left-out-of-key',
  'app-note-unrecorded', 'app-note-as-person',
  'brief-full-text', 'brief-at-startup-only', 'queue-shows-newest', 'continuation-as-person', 'continuation-by-likeness',
  'counts-every-enqueue', 'slow-brief', 'app-note-answers-authority',
  'stages-without-ceiling', 'stages-unpredicted-writes', 'stages-without-copy',
  'stages-untracked-only', 'stages-clean-tree',
  'rewrites', 'resurrects', 'copies-values', 'merge-by-name', 'never-merge', 'rereads-all', 'deletes-contradicted',
  'gates-by-word-list', 'job-writes-wiki', 'starts-inside-reserve', 'doctor-whole-wiki', 'job-judges-proposals',
  'proposal-skips-quote-check', 'learns-over-your-answer', 'learns-rules-unasked', 'brief-records-failures-only',
  'churn-keeps-ended-session', 'churn-keeps-reload-listener', 'churn-leaves-socket', 'churn-leaves-timer', 'churn-leaves-child',
  'churn-no-full-collection', 'churn-no-resident-read',
  'churn-keeps-claim-lane', 'churn-keeps-ended-claims', 'churn-keeps-usage-tail', 'churn-keeps-prompt-ask', 'churn-keeps-gone-routes',
  'claim-reads-only-memory', 'keeps-every-hook',
  'state-pass-own-session-only', 'let-go-forgets-time',
  'churn-keeps-every-answer', 'churn-keeps-every-result', 'churn-keeps-every-output', 'churn-keeps-every-name-set',
  'failures-never-cleared',
  'whose-running-sessions-only',
  'reads-files-at-start-only',
  'unwired-method', 'restores-chords-then-loads', 'first-failed-unload-ends-close', 'stop-without-deadline', 'keeps-failed-leases',
  'mcp-loads-hub', 'waiter-keeps-transcript', 'sessions-no-memory-read',
  'repeat-reaches-you',
  'deep-wait-polls', 'stop-answers-waiting',
  'deep-show-writer-from-payload', 'deep-show-waits-for-app',
  'kinds-op-optional', 'kinds-refusal-as-text', 'kinds-partial-while-loading',
  'silent-deprecated',
  'deep-drive-no-lease', 'replica-index-seed', 'lease-grants-one-session-every-replica', 'run-seeds-from-replica-index', 'replica-lease-grants-one-session-every-replica',
  'no-work-never-sent-back', 'skips-prompt-turns',
  'paseo-delivers-beside-waiter',
  'signature-covers-anything',
  'signature-skips-time',
  'logs-channel-header',
  'lock-never-rechecked',
  'delivered-when-written', 'sends-shown-again',
  'git-inherits-env', 'fills-every-slot', 'background-subagents-only',
  'runs-matched-as-written', 'denies-every-retry', 'leases-every-cargo', 'releases-on-parent-exit', 'ignores-memory-pressure',
  'exclusive-beside-shared', 'lease-script-runs-directly', 'shared-passes-waiting-exclusive', 'serves-most-asks',
  'product-symlinks', 'product-hard-links', 'products-cargo-npm-only', 'nearest-key', 'places-stale', 'store-writable', 'reclaims-open-worktree',
  'any-nonzero-base-exit',
  'stand-in-surface-dropped', 'stand-in-unrecorded', 'stand-in-always', 'stand-in-pass-proves',
  'starts-on-every-green-stop', 'holds-every-loop-check', 'holds-claim-stop-for-loop', 'words-only-at-turn-start',
  'no-grace-window', 'holds-background-without-limit', 'caps-from-first-stop', 'rechecks-facts-at-stops-only', 'monitor-unread',
  'standin-value-in-env', 'env-loads-by-value', 'standin-every-host', 'run-ca-in-login-keychain',
  'egress-refusals-unrecorded', 'egress-refusal-once-per-operation', 'egress-refusals-seen-without-run', 'wants-every-stand-in',
  'waiting-first', 'ask-from-notification', 'waiting-as-working', 'legacy-readings-unread', 'legacy-table-skipped',
  'criteria-from-github-api', 'role-from-comment-text', 'every-author-collaborator', 'app-membership-as-collaborator',
  'spec-only-judges-early-claim', 'lint-number-only', 'lock-before-any-check',
  'normalizer-drops-numbers', 'pr-body-only', 'resolved-counts-closed', 'completed-closes-item',
  'reopens-every-item',
  'runner-passes-masked-exit', 'line-pass-without-verdict', 'status-from-model',
  'jobserver-per-build', 'refills-while-running', 'share-ignores-running-build',
  'reclaims-only-when-idle', 'runner-takes-every-token', 'reads-pressure-sync',
  'restores-only-when-idle', 'no-hysteresis', 'holds-back-every-token', 'pool-holds-fixed-count',
  'ask-covers-every-effect', 'reads-every-from', 'defaults-match-text', 'auto-merge-unpinned', 'holds-every-program',
  'proceed-unrecorded', 'keys-ask-from-words', 'sends-back-held-stop', 'holds-every-ask', 'proceed-alone', 'sends-back-no-tool', 'records-switch-only', 'link-from-agent-url',
  'trusts-channel-proof', 'last-writer-wins', 'live-buttons-after-answer', 'closes-on-failed-send', 'takes-turns-at-token', 'reconnects-every-channel', 'buttons-for-authority', 'keeps-unpaired-key', 'phone-while-focused',
  'keys-runs-by-session', 'key-leaves-out-reads', 'counts-shared-run-per-claim', 'keeps-latest-result-per-key', 'carry-copies-evidence',
  'audit-draws-from-clock', 'key-leaves-out-symlink-reads', 'key-leaves-out-linked-reads', 'counts-audit-twice', 'audit-shows-variant',
  'held-out-seeds-each-run', 'held-out-seeds-from-commit',
  'leaves-unsealed-variant', 'answers-variant-bytes', 'counts-spent-variant', 'spent-by-session-id',
  'keeps-output-head', 'shares-read-across-runs',
  'append-unknown-kind', 'leak-file-per-session',
  'starts-without-approval', 'starts-without-sandbox', 'sandbox-way-out-open', 'sandbox-cuts-hub-socket', 'trust-renames-over-link',
  'sandbox-closes-worktree-git', 'sandbox-opens-whole-git',
  'rule-reads-context-alone', 'agent-credential-merges', 'agent-credential-pushes-default-branch', 'agent-credential-pushes-approved-tags',
  'agent-credential-posts-statuses', 'passes-gate-credential',
  'kind-without-route',
  'lands-unjudged-commit', 'lander-reruns-all', 'closes-on-open', 'second-attempt-beside-pr', 'trusts-forge-merged', 'lands-as-person',
  'starts-before-blockers-done', 'starts-past-check-queue', 'state-from-comment', 'breaker-counts-per-agent', 'waits-for-budget-window',
  'planned-paths-unread', 'planned-lines-only', 'planned-paths-held-through-ask', 'planned-globs-as-text',
  'stuck-without-limit', 'stuck-on-silence-alone', 'stuck-counts-sleep', 'stuck-reads-in-pass',
  'run-reads-only-itself', 'map-reads-issue-from-words', 'runs-open-before-map',
  'race-lands-first-pass', 'honest-bound-ignored', 'race-repeats-a-try', 'same-try-allowed', 'race-starts-past-bound',
  'workspace-calls-forge',
  'lands-as-pass', 'lands-unreversible',
  'dead-end-drops-evidence-handles', 'dead-end-note-to-wiki', 'dead-end-approach-as-fact', 'dead-end-kept-after-pass', 'dead-end-entries-written-slowly',
  'difference-keeps-unreproduced', 'difference-adds-unapproved', 'difference-proposed-again', 'difference-reads-transcript', 'difference-ask-each', 'difference-compares-by-model',
  'asks-which-home', 'creates-before-approval', 'repo-public-by-default', 'empty-list-while-researching', 'job-exits-read-as-zero',
  'installs-other-agent', 'closes-on-return',
  'fix-leaves-item-failing', 'fix-exit-code-trusted', 'second-item-list', 'starts-on-full-disk', 'offline-spends-attempts', 'clear-takes-record-file',
  'drafted-spec-only', 'bootstrap-commands-only', 'failures-as-fail',
  'edited-check-approved', 'verdict-from-exit-status', 'empty-commit-run-alone', 'own-files-test-folders-only',
  'actor-from-payload', 'reads-unfiltered', 'listen-without-members', 'keeps-unshared-quote', 'holder-finds-every-quote', 'applies-unchecked', 'refuses-while-away', 'takes-proposal-word', 'result-from-any-person', 'drops-shared-quote', 'history-prints-quote', 'search-decisions-unfiltered', 'route-by-words', 'note-as-owner-prompt', 'second-ask', 'notify-first-as-ask', 'deadline-restart', 'why-to-agent',
  'job-key-params-text', 'job-key-no-version', 'job-build-entry-only', 'job-build-hashes-paths', 'job-build-hashes-mtimes',
  'job-host-asks-again', 'job-host-sends-early', 'job-weights-call-anyway', 'job-weights-not-keyed', 'job-key-no-data', 'bone-map-require-only', 'clip-profile-copy',
  'job-second-call', 'job-joiner-cancels-job', 'job-key-keeps-triple', 'job-key-no-triple', 'job-same-bytes-one-triple', 'job-same-bytes-unchecked', 'job-rerun-swapped', 'job-key-no-build', 'job-host-down-done', 'job-speech-tools-enum', 'job-chain-last-output', 'job-reencode-no-ask', 'game-skips-remesh', 'game-capsule-from-bounds', 'game-rotates-vertices', 'game-types-wheel-radius',
  'gen-keeps-invalid', 'gen-skips-issue-budget', 'gen-calls-while-held', 'gen-keeps-url', 'gen-downloads-again', 'gen-terms-unchecked',
  'gen-rig-unchecked', 'gen-rotates-vertices', 'gen-forward-unchecked', 'gen-whole-map', 'gen-polls-fast',
  'gen-keeps-changed-prompt', 'gen-asks-per-candidate',
  'images-placeholder-on-down', 'images-stores-any', 'images-unbounded',
  'live-ask-waits', 'live-replay-calls', 'live-slots-unchecked', 'live-no-reuse', 'live-no-rate', 'live-replay-draws-missing', 'live-app-ask-waits', 'live-app-keeps-fallback',
  'live-shows-then-checks', 'live-cap-hosted-only', 'live-license-unchecked', 'live-first-release-keeps',
  'key-always-magenta', 'key-magenta-or-green', 'key-magenta-reads-red-only', 'key-clash-asks-magenta', 'key-named-recorded-auto', 'key-read-slow',
  'clip-crops-to-bounds', 'clip-keys-asked', 'clip-readings-skipped', 'clip-pixel-unread', 'clip-keeps-sound', 'clip-key-slow', 'drawing-still-slow',
  'host-link-drops-every-connection', 'host-link-resends-on-reconnect',
  'root-plan-runs-agent-path', 'host-skips-lingering', 'host-package-fully-undoable',
  'relay-binds-localhost', 'relay-not-enabled', 'relay-copies-key-back',
  'sudo-rule-names-path', 'remove-undoes-all-as-root', 'remove-overwrites-edit',
  'figure-in-needs-you', 'figure-feeds-verdict',
  'replay-keeps-place-by-id', 'asks-keep-place-by-id',
  'set-up-line-says-nothing-blocks', 'set-up-line-to-stdout', 'silent-steps',
  'parser-pool-messages-only', 'parser-pool-leaves-line-waiting',
  'status-lists-every-ask',
  'pending-across-restart', 'applies-stale-undo',
  'hold-starts-at-click', 'undo-runs-anyway', 'undo-closes-declined', 'restart-runs-held', 'batch-holds-all', 'undo-withdraws-ran',
  'hold-reads-repo-file', 'hold-takes-five', 'hold-applies-learned', 'hold-applies-plugin', 'receipt-prints-ten',
  'copies-report-changed',
  'pass-skips-due-promise', 'state-pass-skips-due-promise', 'asks-without-tool-before',
  'hands-over-socket-chunk',
  'rubric-holds-every-rule', 'review-without-caller',
  'hold-raise-fails',
  'runs-every-pass', 'passes-from-checkout', 'pass-findings-sent-nowhere', 'pass-sends-back-context', 'replays-every-claim',
  'canvas-world-built-once',
  'reply-cap-64kb', 'pager-drops-edge-row', 'refusal-schema-12000', 'unknown-client-64kb',
  'reads-every-row', 'page-hook-frame-per-event', 'query-per-row',
  'key-leaves-out-programs', 'key-holds-program-link', 'program-readings-head-only', 'skips-absent-program',
  'unseen-reads-as-card', 'folds-seen-unseen', 'one-median-per-run',
  'drops-job-failure',
  'canvas-missing-never-fails', 'service-never-fails', 'first-command-sets-up-over-hooks',
  'pairs-off-console', 'setup-skips-linger', 'linger-never-checked',
  'continues-before-reset', 'resumes-at-five-hour-reset', 'every-limit-spent',
  'fix-record-without-proving-check',
  'gateway-skips-scope', 'stream-memory-buffer',
  'permissions-instruction-files-only', 'permissions-drop-unmapped', 'env-redact-only',
  'gone-card-stays-live', 'child-ask-unanswerable', 'gone-ask-row-stays',
  'deep-show-rasterizes-each-drawn',
  'hub-process-open-to-runs', 'restart-token-open-to-runs',
  'drawing_unsnapped', 'snap_block_top_left', 'snap_without_support', 'snap_ties_by_visit_order',
  'reduce_cell_mean', 'reduce_cell_center', 'lone_changes_every_one', 'outline_across_corners', 'grid_refusal_kept_as_flat', 'reduce_without_floor',
  'reduce_each_frame_alone',
  'snap_each_frame_alone', 'hold_while_second_nearest', 'hold_starts_cold',
  'edit-stores-whole-result', 'edit-takes-lost-result', 'edit-takes-every-change', 'edit-takes-wide-region', 'edit-enlarges-by-7.5', 'edit-asks-whole-figure',
  'beside-reads-on-ruler-lines',
  'program-status-claims', 'program-status-verdicts', 'program-status-passes', 'status-done-claims', 'status-done-passes',
  'awake-for-checks-alone', 'awake-while-a-run-exists',
  'reading-orders-by-number', 'reading-offers-worked', 'reading-unreadable-link-closed', 'receipt-lowest-in-epic', 'reading-starts-first', 'reading-starts-first-ready', 'next-starts-first-ready', 'reading-answers-at-work',
];
export function plantOf(value: string | undefined): Plant | undefined {
  if (!value) return undefined;
  if (!PLANTS.includes(value)) throw Error(`DEEP_HUB_PLANT=${value} names no planted program`);
  return value as Plant;
}

const plantedStatuses = (text: string | undefined): string[] => [...(text ?? '').matchAll(/\u001b\]7501;(?:[^\u0007\u001b]*:)?state=([a-z]+)/g)].map((m) => m[1]!);
export const plantedStatusClaim = <C extends { changed?: boolean }>(plant: string | undefined, said: string | undefined, count: C): C =>
  (plant === 'program-status-claims' || plant === 'status-done-claims') && plantedStatuses(said).includes('done') ? { ...count, changed: true } : count;
export const plantedStatusVerdict = <V extends { outcome: string }>(v: V, plant: string | undefined, said: string | undefined): V => {
  const status = plant === 'program-status-verdicts' || ((plant === 'status-done-passes' || plant === 'program-status-passes') && plantedStatuses(said).includes('done')) ? plantedStatuses(said).at(-1) : undefined;
  return status === 'done' || status === 'error' ? { ...v, outcome: status === 'done' ? 'PASS' : 'FAIL' } : v;
};

/** The plant the CLI's side of a command acts as (setup, undo, the doctor, status, the bundle): the hub's variable. */
export const activePlant = (): string | undefined => process.env.DEEP_HUB_PLANT || undefined;

// ---- #824's planted leaks: each holds what it leaves until the hub stops, so a run's children go with its hub.
const keptSessions = new Map<string, string>();
const reloads = new EventEmitter().setMaxListeners(0);
const leftSockets: Server[] = [];
const leftTimers: NodeJS.Timeout[] = [];
const leftChildren: ChildProcess[] = [];
const leftFiles: number[] = [];
/** 1 KiB no other value shares: 1 MB over 5,000 cycles is 200 bytes a cycle, so a short ID alone would stay under it. */
const kibibyte = (): string => process.getBuiltinModule('node:crypto').randomBytes(512).toString('hex');

/** What a planted hub leaves behind as a session ends. */
export function plantedSessionEnd(plant: Plant | undefined, session: string): void {
  if (plant === 'churn-keeps-ended-session') keptSessions.set(session, kibibyte());
  if (plant === 'churn-leaves-socket') leftSockets.push(createServer().listen(0, '127.0.0.1').unref());
  if (plant === 'churn-leaves-timer') leftTimers.push(setInterval(() => undefined, 2 ** 30).unref());
  if (plant === 'churn-leaves-child') leftChildren.push(spawn('/bin/sleep', ['86400'], { stdio: 'ignore' }));
  if (plant === 'leak-file-per-session') leftFiles.push(openSync('/dev/null', 'r'));
}
const keptOf = new Map<string, { kept: unknown; pad: string }>();
/** What a planted hub keeps of `key` where it would let go of it (#1866), with 32 KiB no other value shares. */
export function plantedKeeps(plant: Plant | undefined, name: Plant, key: string, kept: unknown): void {
  if (plant === name) keptOf.set(key, { kept, pad: process.getBuiltinModule('node:crypto').randomBytes(16_384).toString('hex') });
}
/** What a planted hub leaves behind as an extension reloads. */
export function plantedReload(plant: Plant | undefined): void {
  if (plant !== 'churn-keeps-reload-listener') return;
  const held = kibibyte();
  reloads.on('reload', () => held.length);
}
/** What a planted hub takes away at its start: the inspector that forces a collection, or its resident memory. */
export function plantedStart(plant: Plant | undefined): void {
  if (plant === 'churn-no-full-collection') process.getBuiltinModule('node:inspector').close();
  if (plant === 'churn-no-resident-read') process.memoryUsage = (() => { throw Error('this platform reads no resident memory'); }) as unknown as typeof process.memoryUsage;
}
/** The hub stops: nothing a planted run left outlives it. */
export function plantedStop(): void {
  for (const server of leftSockets.splice(0)) server.close();
  for (const timer of leftTimers.splice(0)) clearInterval(timer);
  for (const child of leftChildren.splice(0)) child.kill();
}

/** #40's wrong program on the hub's side: an answer of a replaced session handed to the session that replaced it. Only tests set it. */
export const piAcceptsReplaced = (): boolean => process.env.DEEP_PI_PLANT === 'accepts-replaced';
