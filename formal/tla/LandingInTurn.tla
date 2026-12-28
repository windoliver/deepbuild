---- MODULE LandingInTurn ----
EXTENDS Integers, FiniteSets

CONSTANTS WindowOnlyBlocked, AtomicMerge, RepoPause, DurableIntent

Changes == {"pass", "window", "fail", "invalid"}
Worktrees == {"w1", "w2"}
Outcome == [c \in Changes |-> CASE c = "pass" -> "PASS" [] c = "window" -> "BLOCKED" [] c = "fail" -> "FAIL" [] c = "invalid" -> "INVALID"]
OnlyWindowOpen == [c \in Changes |-> c # "pass"]

VARIABLES main, judgedAt, stage, by, landed, unjudged, dropped, red, repoRed, intent, closed, landedWhileRed, pushes, drops, crashes

vars == <<main, judgedAt, stage, by, landed, unjudged, dropped, red, repoRed, intent, closed, landedWhileRed, pushes, drops, crashes>>

Init ==
  /\ main = 0
  /\ judgedAt = [c \in Changes |-> -1]
  /\ stage = [c \in Changes |-> "idle"]
  /\ by = [c \in Changes |-> "w1"]
  /\ landed = {}
  /\ unjudged = FALSE
  /\ dropped = {}
  /\ red = [w \in Worktrees |-> FALSE]
  /\ repoRed = FALSE
  /\ intent = {}
  /\ closed = {}
  /\ landedWhileRed = FALSE
  /\ pushes = 0
  /\ drops = 0
  /\ crashes = 0

Lands(c) ==
  \/ Outcome[c] = "PASS"
  \/ /\ OnlyWindowOpen[c]
     /\ IF WindowOnlyBlocked THEN Outcome[c] = "BLOCKED" ELSE TRUE

InFlight == intent # {} \/ \E c \in Changes : stage[c] \in {"intent", "merged"}

Paused(w) == IF RepoPause THEN repoRed ELSE red[w]

Judge(c) ==
  /\ c \notin landed
  /\ stage[c] = "idle"
  /\ judgedAt[c] # main
  /\ judgedAt' = [judgedAt EXCEPT ![c] = main]
  /\ UNCHANGED <<main, stage, by, landed, unjudged, dropped, red, repoRed, intent, closed, landedWhileRed, pushes, drops, crashes>>

OutsidePush ==
  /\ pushes < 1
  /\ pushes' = pushes + 1
  /\ main' = main + 1
  /\ UNCHANGED <<judgedAt, stage, by, landed, unjudged, dropped, red, repoRed, intent, closed, landedWhileRed, drops, crashes>>

BeginLand(c, w) ==
  /\ c \notin landed
  /\ stage[c] = "idle"
  /\ judgedAt[c] >= 0
  /\ Lands(c)
  /\ ~Paused(w)
  /\ ~InFlight
  /\ stage' = [stage EXCEPT ![c] = "intent"]
  /\ by' = [by EXCEPT ![c] = w]
  /\ intent' = intent \cup {c}
  /\ UNCHANGED <<main, judgedAt, landed, unjudged, dropped, red, repoRed, closed, landedWhileRed, pushes, drops, crashes>>

Merge(c, drop) ==
  /\ stage[c] = "intent"
  /\ drop => drops < 1
  /\ IF AtomicMerge /\ main # judgedAt[c]
     THEN /\ stage' = [stage EXCEPT ![c] = "idle"]
          /\ intent' = intent \ {c}
          /\ UNCHANGED <<main, landed, unjudged, dropped, landedWhileRed, drops>>
     ELSE /\ stage' = [stage EXCEPT ![c] = "merged"]
          /\ main' = main + 1
          /\ landed' = landed \cup {c}
          /\ unjudged' = (unjudged \/ main # judgedAt[c])
          /\ dropped' = IF drop THEN dropped \cup {c} ELSE dropped
          /\ drops' = IF drop THEN drops + 1 ELSE drops
          /\ landedWhileRed' = (landedWhileRed \/ repoRed)
          /\ UNCHANGED intent
  /\ UNCHANGED <<judgedAt, by, red, repoRed, closed, pushes, crashes>>

Settle(c) ==
  /\ stage[c] = "merged"
  /\ stage' = [stage EXCEPT ![c] = "done"]
  /\ intent' = intent \ {c}
  /\ IF c \in dropped
     THEN /\ repoRed' = TRUE
          /\ red' = IF RepoPause THEN [w \in Worktrees |-> TRUE] ELSE [red EXCEPT ![by[c]] = TRUE]
          /\ UNCHANGED closed
     ELSE /\ closed' = closed \cup {c}
          /\ UNCHANGED <<red, repoRed>>
  /\ UNCHANGED <<main, judgedAt, by, landed, unjudged, dropped, landedWhileRed, pushes, drops, crashes>>

Crash ==
  /\ crashes < 1
  /\ crashes' = crashes + 1
  /\ stage' = [c \in Changes |-> IF stage[c] \in {"intent", "merged"} THEN "lost" ELSE stage[c]]
  /\ intent' = IF DurableIntent THEN intent ELSE {}
  /\ UNCHANGED <<main, judgedAt, by, landed, unjudged, dropped, red, repoRed, closed, landedWhileRed, pushes, drops>>

Recover(c) ==
  /\ stage[c] = "lost"
  /\ c \in intent
  /\ IF c \in landed
     THEN /\ stage' = [stage EXCEPT ![c] = "merged"]
          /\ UNCHANGED intent
     ELSE /\ stage' = [stage EXCEPT ![c] = "idle"]
          /\ intent' = intent \ {c}
  /\ UNCHANGED <<main, judgedAt, by, landed, unjudged, dropped, red, repoRed, closed, landedWhileRed, pushes, drops, crashes>>

Next ==
  \/ \E c \in Changes : Judge(c)
  \/ OutsidePush
  \/ \E c \in Changes, w \in Worktrees : BeginLand(c, w)
  \/ \E c \in Changes, drop \in BOOLEAN : Merge(c, drop)
  \/ \E c \in Changes : Settle(c)
  \/ Crash
  \/ \E c \in Changes : Recover(c)

Spec == Init /\ [][Next]_vars

NeverLandFailOrInvalid == \A c \in landed : Outcome[c] \notin {"FAIL", "INVALID", "INCONCLUSIVE"}

NoUnjudgedTreeOnMain == ~unjudged

RepoWidePauseAcrossWorktrees == ~landedWhileRed

NoLostIssueCloseOnCrash == ~InFlight => \A c \in landed \ dropped : c \in closed

====
