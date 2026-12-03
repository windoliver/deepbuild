---- MODULE CpuJobPoolAndPressure ----
EXTENDS Integers

CONSTANTS Tokens, ReclaimOnEnd, CapRunner, AsyncPressure

Builds == {"A", "B"}
Share == IF Tokens \div 2 > 2 THEN Tokens \div 2 ELSE 2
Polls == 3
Min(a, b) == IF a < b THEN a ELSE b

VARIABLES state, first, pipe, jobs, free, runner, runnerTokens, beside, polls, blocked

vars == <<state, first, pipe, jobs, free, runner, runnerTokens, beside, polls, blocked>>

Own(b) == first[b] + pipe[b] + jobs[b]
Out == Own("A") + Own("B")
Others == \E b \in Builds : state[b] # "ended"

Init ==
  /\ state = [b \in Builds |-> "queued"]
  /\ first = [b \in Builds |-> 0]
  /\ pipe = [b \in Builds |-> 0]
  /\ jobs = [b \in Builds |-> 0]
  /\ free = Tokens
  /\ runner = "queued"
  /\ runnerTokens = 0
  /\ beside = FALSE
  /\ polls = 0
  /\ blocked = 0

Start(b) ==
  /\ state[b] = "queued"
  /\ free >= 1
  /\ state' = [state EXCEPT ![b] = "running"]
  /\ first' = [first EXCEPT ![b] = 1]
  /\ free' = free - 1
  /\ UNCHANGED <<pipe, jobs, runner, runnerTokens, beside, polls, blocked>>

Lend(b) ==
  /\ state[b] = "running"
  /\ free >= 1
  /\ pipe' = [pipe EXCEPT ![b] = @ + 1]
  /\ free' = free - 1
  /\ UNCHANGED <<state, first, jobs, runner, runnerTokens, beside, polls, blocked>>

TakeBack(b) ==
  /\ state[b] = "running"
  /\ pipe[b] >= 1
  /\ pipe' = [pipe EXCEPT ![b] = @ - 1]
  /\ free' = free + 1
  /\ UNCHANGED <<state, first, jobs, runner, runnerTokens, beside, polls, blocked>>

JobReads(b) ==
  /\ state[b] = "running"
  /\ pipe[b] >= 1
  /\ pipe' = [pipe EXCEPT ![b] = @ - 1]
  /\ jobs' = [jobs EXCEPT ![b] = @ + 1]
  /\ UNCHANGED <<state, first, free, runner, runnerTokens, beside, polls, blocked>>

JobGives(b) ==
  /\ state[b] = "running"
  /\ jobs[b] >= 1
  /\ jobs' = [jobs EXCEPT ![b] = @ - 1]
  /\ pipe' = [pipe EXCEPT ![b] = @ + 1]
  /\ UNCHANGED <<state, first, free, runner, runnerTokens, beside, polls, blocked>>

Kill(b) ==
  /\ state[b] = "running"
  /\ state' = [state EXCEPT ![b] = "killed"]
  /\ UNCHANGED <<first, pipe, jobs, free, runner, runnerTokens, beside, polls, blocked>>

Finish(b) ==
  /\ state[b] = "running"
  /\ jobs[b] = 0
  /\ state' = [state EXCEPT ![b] = "gone"]
  /\ UNCHANGED <<first, pipe, jobs, free, runner, runnerTokens, beside, polls, blocked>>

GroupGone(b) ==
  /\ state[b] = "killed"
  /\ state' = [state EXCEPT ![b] = "gone"]
  /\ UNCHANGED <<first, pipe, jobs, free, runner, runnerTokens, beside, polls, blocked>>

Reclaim(b) ==
  /\ state[b] = "gone"
  /\ ReclaimOnEnd \/ jobs[b] = 0
  /\ state' = [state EXCEPT ![b] = "ended"]
  /\ free' = free + IF ReclaimOnEnd THEN Own(b) ELSE first[b] + pipe[b]
  /\ first' = [first EXCEPT ![b] = 0]
  /\ pipe' = [pipe EXCEPT ![b] = 0]
  /\ jobs' = [jobs EXCEPT ![b] = IF ReclaimOnEnd THEN 0 ELSE @]
  /\ UNCHANGED <<runner, runnerTokens, beside, polls, blocked>>

KilledEnds(b) ==
  /\ ~ReclaimOnEnd
  /\ state[b] = "gone"
  /\ jobs[b] >= 1
  /\ state' = [state EXCEPT ![b] = "ended"]
  /\ free' = free + first[b] + pipe[b]
  /\ first' = [first EXCEPT ![b] = 0]
  /\ pipe' = [pipe EXCEPT ![b] = 0]
  /\ UNCHANGED <<jobs, runner, runnerTokens, beside, polls, blocked>>

RefillWhenIdle ==
  /\ \A b \in Builds : state[b] \in {"queued", "ended"}
  /\ runner # "running"
  /\ \E b \in Builds : jobs[b] >= 1
  /\ free' = free + jobs["A"] + jobs["B"]
  /\ jobs' = [b \in Builds |-> 0]
  /\ UNCHANGED <<state, first, pipe, runner, runnerTokens, beside, polls, blocked>>

RunnerStarts ==
  /\ runner = "queued"
  /\ free >= 1
  /\ LET most == IF CapRunner /\ Others THEN Min(free, Share) ELSE free
     IN runnerTokens' = most
  /\ free' = free - runnerTokens'
  /\ beside' = Others
  /\ runner' = "running"
  /\ UNCHANGED <<state, first, pipe, jobs, polls, blocked>>

RunnerEnds ==
  /\ runner = "running"
  /\ runner' = "done"
  /\ free' = free + runnerTokens
  /\ runnerTokens' = 0
  /\ UNCHANGED <<state, first, pipe, jobs, beside, polls, blocked>>

ReadsPressure ==
  /\ polls < Polls
  /\ polls' = polls + 1
  /\ blocked' = IF AsyncPressure THEN blocked ELSE blocked + 1
  /\ UNCHANGED <<state, first, pipe, jobs, free, runner, runnerTokens, beside>>

Next ==
  \/ \E b \in Builds : Start(b) \/ Lend(b) \/ TakeBack(b) \/ JobReads(b) \/ JobGives(b) \/ Kill(b) \/ Finish(b) \/ GroupGone(b) \/ Reclaim(b) \/ KilledEnds(b)
  \/ RefillWhenIdle
  \/ RunnerStarts
  \/ RunnerEnds
  \/ ReadsPressure

Spec == Init /\ [][Next]_vars

TokensConserved == free + runnerTokens + Out = Tokens

ZeroPermanentTokenLeak == \A b \in Builds : state[b] = "ended" => Own(b) = 0

NoGreedyAllTokenStarvation == beside => runnerTokens <= Share

ZeroSyncEventLoopSysctl == blocked = 0

====
