---- MODULE SchedulerFairnessAndHOL ----
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Aging, Backfill, Reserve, Turns, Coalesce, Burst

Parts == {"gate", "mem", "canvas"}

AgedAfter == 1
Worktrees == {"a", "b", "c"}
Ranks == {0, 1}

Passes == 4
Waiters == {"big", "small1", "small2"}
Need == [w \in Waiters |-> IF w = "big" THEN 12 ELSE 1]
Readings == {10, 14}

Writers == {"A", "B"}
Bound == [w \in Writers |-> IF w = "A" THEN Burst ELSE 1]

VARIABLES
  part,
  q, rank, over, bWaitedRounds,
  line, running, outside, held, passed, smallBlockedByBig, bigPassedOnceItFit,
  lanes, order, stamp, turn, inFlight, sent, sessionBQueuedBehindA

gateVars == <<q, rank, over, bWaitedRounds>>
memVars == <<line, running, outside, held, passed, smallBlockedByBig, bigPassedOnceItFit>>
canvasVars == <<lanes, order, stamp, turn, inFlight, sent, sessionBQueuedBehindA>>
vars == <<part, gateVars, memVars, canvasVars>>

Range(s) == {s[i] : i \in DOMAIN s}
Drop(s, i) == [j \in 1..(Len(s) - 1) |-> IF j < i THEN s[j] ELSE s[j + 1]]
Pos(s, x) == CHOOSE i \in DOMAIN s : s[i] = x
Ahead(s, x) == {s[j] : j \in 1..(Pos(s, x) - 1)}
Cap(n, m) == IF n > m THEN m ELSE n

Key(w) == IF Aging /\ over[w] >= AgedAfter THEN -1 ELSE rank[w]
StartsNext(i) == \A j \in DOMAIN q : Key(q[i]) < Key(q[j]) \/ (Key(q[i]) = Key(q[j]) /\ i <= j)

GateInit ==
  /\ q = <<>>
  /\ rank = [w \in Worktrees |-> 0]
  /\ over = [w \in Worktrees |-> 0]
  /\ bWaitedRounds = 0

Stop(w) ==
  /\ w \notin Range(q)
  /\ q' = Append(q, w)
  /\ \E r \in Ranks : rank' = [rank EXCEPT ![w] = r]
  /\ over' = [over EXCEPT ![w] = 0]
  /\ UNCHANGED bWaitedRounds

StopAgain(w) ==
  /\ w \in Range(q)
  /\ \E r \in Ranks : rank' = [rank EXCEPT ![w] = r]
  /\ UNCHANGED <<q, over, bWaitedRounds>>

Dispatch ==
  \E i \in DOMAIN q :
    /\ StartsNext(i)
    /\ q' = Drop(q, i)
    /\ over' = [w \in Worktrees |-> IF w \in Range(q) /\ Pos(q, w) < i THEN Cap(over[w] + 1, 3) ELSE over[w]]
    /\ bWaitedRounds' = IF "b" \in Range(q) /\ Pos(q, "b") < i THEN Cap(over["b"] + 1, 3) ELSE bWaitedRounds
    /\ UNCHANGED rank

Gate == Dispatch \/ \E w \in Worktrees : Stop(w) \/ StopAgain(w)

RECURSIVE Sum(_)
Sum(S) == IF S = {} THEN 0 ELSE LET x == CHOOSE x \in S : TRUE IN Need[x] + Sum(S \ {x})
Fits(w) == outside - Sum(running) >= Need[w]
Passable(x) == Backfill /\ held[x] /\ passed[x] < Passes /\ (Reserve => ~Fits(x))
OnlyOutsideHolds(x) == held[x] /\ ~Fits(x) /\ passed[x] < Passes

MemInit ==
  /\ line = <<>>
  /\ running = {}
  /\ outside = 10
  /\ held = [w \in Waiters |-> FALSE]
  /\ passed = [w \in Waiters |-> 0]
  /\ smallBlockedByBig = FALSE
  /\ bigPassedOnceItFit = FALSE

Attempt(w, l) ==
  LET before == Ahead(l, w) IN
  IF \A x \in before : Passable(x)
  THEN IF Fits(w)
       THEN /\ line' = Drop(l, Pos(l, w))
            /\ running' = running \cup {w}
            /\ passed' = [x \in Waiters |-> IF x \in before THEN passed[x] + 1 ELSE passed[x]]
            /\ held' = [held EXCEPT ![w] = FALSE]
            /\ bigPassedOnceItFit' = (bigPassedOnceItFit \/ ("big" \in before /\ Fits("big")))
            /\ UNCHANGED smallBlockedByBig
       ELSE /\ line' = l
            /\ held' = [held EXCEPT ![w] = TRUE]
            /\ UNCHANGED <<running, passed, smallBlockedByBig, bigPassedOnceItFit>>
  ELSE /\ line' = l
       /\ held' = [held EXCEPT ![w] = FALSE]
       /\ smallBlockedByBig' = (smallBlockedByBig \/ (w /= "big" /\ Fits(w) /\ "big" \in before /\ \A x \in before : OnlyOutsideHolds(x)))
       /\ UNCHANGED <<running, passed, bigPassedOnceItFit>>

Join(w) ==
  /\ w \notin Range(line) /\ w \notin running
  /\ Attempt(w, Append(line, w))
  /\ UNCHANGED outside

Poll(w) ==
  /\ w \in Range(line)
  /\ Attempt(w, line)
  /\ UNCHANGED outside

End(w) ==
  /\ w \in running
  /\ running' = running \ {w}
  /\ passed' = [passed EXCEPT ![w] = 0]
  /\ UNCHANGED <<line, outside, held, smallBlockedByBig, bigPassedOnceItFit>>

Reading ==
  /\ \E o \in Readings \ {outside} : outside' = o
  /\ UNCHANGED <<line, running, held, passed, smallBlockedByBig, bigPassedOnceItFit>>

Mem == Reading \/ \E w \in Waiters : Join(w) \/ Poll(w) \/ End(w)

CanvasInit ==
  /\ lanes = [w \in Writers |-> 0]
  /\ order = <<>>
  /\ stamp = [w \in Writers |-> 0]
  /\ turn = 0
  /\ inFlight = "none"
  /\ sent = [w \in Writers |-> 0]
  /\ sessionBQueuedBehindA = 0

Waiting == {w \in Writers : lanes[w] > 0}
Picks(w) == IF Turns = "served" THEN \A v \in Waiting : stamp[w] <= stamp[v] ELSE w = Head(order)

Play(w, l, o) ==
  /\ inFlight' = w
  /\ lanes' = [l EXCEPT ![w] = l[w] - 1]
  /\ order' = LET rest == SelectSeq(o, LAMBDA v : v /= w) IN IF l[w] > 1 THEN Append(rest, w) ELSE rest
  /\ stamp' = [stamp EXCEPT ![w] = turn + 1]
  /\ turn' = turn + 1

Send(w) ==
  /\ sent[w] < Bound[w]
  /\ sent' = [sent EXCEPT ![w] = sent[w] + 1]
  /\ LET l == [lanes EXCEPT ![w] = IF Coalesce THEN 1 ELSE lanes[w] + 1]
         o == IF w \in Range(order) THEN order ELSE Append(order, w)
     IN IF inFlight = "none"
        THEN /\ Play(w, l, o)
             /\ UNCHANGED sessionBQueuedBehindA
        ELSE /\ lanes' = l
             /\ order' = o
             /\ sessionBQueuedBehindA' = IF w = "B" /\ inFlight = "A" THEN 1 ELSE sessionBQueuedBehindA
             /\ UNCHANGED <<stamp, turn, inFlight>>

Done ==
  /\ inFlight /= "none"
  /\ IF Waiting = {}
     THEN /\ inFlight' = "none"
          /\ stamp' = [w \in Writers |-> 0]
          /\ turn' = 0
          /\ UNCHANGED <<lanes, order, sessionBQueuedBehindA>>
     ELSE \E w \in Waiting :
            /\ Picks(w)
            /\ Play(w, lanes, order)
            /\ sessionBQueuedBehindA' = IF w = "A" /\ lanes["B"] > 0 THEN sessionBQueuedBehindA + 1 ELSE sessionBQueuedBehindA
  /\ UNCHANGED sent

Canvas == Done \/ \E w \in Writers : Send(w)

Init == part \in Parts /\ GateInit /\ MemInit /\ CanvasInit
Next ==
  \/ part = "gate" /\ Gate /\ UNCHANGED <<part, memVars, canvasVars>>
  \/ part = "mem" /\ Mem /\ UNCHANGED <<part, gateVars, canvasVars>>
  \/ part = "canvas" /\ Canvas /\ UNCHANGED <<part, gateVars, memVars>>
Spec == Init /\ [][Next]_vars

BoundedWorktreeWait == bWaitedRounds <= 2
NoMemoryQueueHOL == ~smallBlockedByBig
HeadRunsOnceItFits == ~bigPassedOnceItFit
NoCanvasWriterFloodHOL == sessionBQueuedBehindA <= 1
OneWaitingPerWriter == \A w \in Writers : lanes[w] <= 1
====
