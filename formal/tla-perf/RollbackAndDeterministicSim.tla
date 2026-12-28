---- MODULE RollbackAndDeterministicSim ----
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Resize, Truncate, HashV128

MaxPages == 2
MaxCheckpoints == 3
MaxWrites == 3
Bytes == {0, 1}
Last == 4
Steps == 1..Last
Kinds == {"i32", "v128"}
Global == [Kinds -> Bytes]

VARIABLES
  part,
  mem, dirty, writes, ring, panicked,
  baked, back, rerunTo, again,
  left, right

memVars == <<mem, dirty, writes, ring, panicked>>
occVars == <<baked, back, rerunTo, again>>
hashVars == <<left, right>>
vars == <<part, memVars, occVars, hashVars>>

Parts == {"mem", "occ", "hash"}

Max(a, b) == IF a > b THEN a ELSE b
Top(S) == CHOOSE x \in S : \A y \in S : y <= x

Merge(whole, pages) ==
  LET len == IF Resize THEN Max(Len(whole), Top({0} \cup DOMAIN pages)) ELSE Len(whole)
  IN [i \in 1..len |-> IF i \in DOMAIN pages THEN pages[i] ELSE IF i <= Len(whole) THEN whole[i] ELSE 0]

Fits(whole, pages) == Resize \/ \A p \in DOMAIN pages : p <= Len(whole)

MemInit ==
  /\ mem = <<0>>
  /\ dirty = {}
  /\ writes = 0
  /\ ring = << [whole |-> <<0>>, pages |-> [p \in {} |-> 0], truth |-> <<0>>] >>
  /\ panicked = FALSE

Write(p, b) ==
  /\ writes < MaxWrites
  /\ p \in 1..Len(mem)
  /\ mem' = [mem EXCEPT ![p] = b]
  /\ dirty' = dirty \cup {p}
  /\ writes' = writes + 1
  /\ UNCHANGED <<ring, panicked>>

Grow ==
  /\ Len(mem) < MaxPages
  /\ mem' = Append(mem, 0)
  /\ dirty' = dirty \cup {Len(mem) + 1}
  /\ UNCHANGED <<writes, ring, panicked>>

Checkpoint ==
  /\ Len(ring) < MaxCheckpoints
  /\ ring' = Append(ring, [whole |-> <<>>, pages |-> [p \in dirty |-> mem[p]], truth |-> mem])
  /\ dirty' = {}
  /\ UNCHANGED <<mem, writes, panicked>>

Thin ==
  /\ Len(ring) >= 2
  /\ ~panicked
  /\ LET first == ring[1]
         later == ring[2]
     IN IF Fits(first.whole, later.pages)
        THEN /\ ring' = <<[whole |-> Merge(first.whole, later.pages), pages |-> [p \in {} |-> 0], truth |-> later.truth]>>
                        \o SubSeq(ring, 3, Len(ring))
             /\ UNCHANGED panicked
        ELSE /\ panicked' = TRUE
             /\ UNCHANGED ring
  /\ UNCHANGED <<mem, dirty, writes>>

Mem == Grow \/ Checkpoint \/ Thin \/ \E p \in 1..MaxPages, b \in Bytes : Write(p, b)

OccOff == baked = {} /\ back = 1 /\ rerunTo = 0 /\ again = {}
HashOff == left = [k \in Kinds |-> 0] /\ right = left

OccInit ==
  /\ baked \in SUBSET Steps
  /\ back \in Steps
  /\ rerunTo \in (back - 1)..Last
  /\ again \in SUBSET (back..rerunTo)

Replaced == back..Last
AfterRollback == IF Truncate THEN (baked \ Replaced) \cup again ELSE baked \cup again


Encoded(g) == IF HashV128 THEN <<g["i32"], g["v128"]>> ELSE <<g["i32"]>>

HashInit == left \in Global /\ right \in Global

Init ==
  /\ part \in Parts
  /\ MemInit
  /\ IF part = "occ" THEN OccInit ELSE OccOff
  /\ IF part = "hash" THEN HashInit ELSE HashOff
Next == part = "mem" /\ Mem /\ UNCHANGED <<part, occVars, hashVars>>
Spec == Init /\ [][Next]_vars

Restores(c) == Merge(c.whole, c.pages) = c.truth

SafeCheckpointMergeOnGrow ==
  /\ ~panicked
  /\ Restores(ring[1])

NoPhantomRollbackOccurrences == \A k \in AfterRollback : k < back \/ k \in again

CompleteStateHashing == left /= right => Encoded(left) /= Encoded(right)
====
