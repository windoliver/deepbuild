---- MODULE HostMemoryAndSoakBounds ----
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Whole, Carry, KeepsAll

N == 5
Window == 2
Reach == 1
MaxIds == 5
MaxOpen == 2

NoRunOfThree(s) == \A i \in 1..(Len(s) - 2) : ~(s[i] = 1 /\ s[i + 1] = 1 /\ s[i + 2] = 1)
Inputs == {s \in [1..N -> {0, 1}] : NoRunOfThree(s)}

Masked(s, i) == s[i] = 1 /\ ((i > 1 /\ s[i - 1] = 1) \/ (i < Len(s) /\ s[i + 1] = 1))
Scrub(s) == [i \in 1..Len(s) |-> IF Masked(s, i) THEN 2 ELSE s[i]]

Crosses(s, c) == s[c] = 1 /\ s[c + 1] = 1
SafeCut(s) == CHOOSE c \in 1..Window : ~Crosses(s, c) /\ \A d \in (c + 1)..Window : Crosses(s, d)

VARIABLES input, read, held, out, next, open, kept

scrubVars == <<input, read, held, out>>
soakVars == <<next, open, kept>>
vars == <<scrubVars, soakVars>>

Init ==
  /\ input \in Inputs
  /\ read = 0
  /\ held = <<>>
  /\ out = <<>>
  /\ next = 1
  /\ open = {}
  /\ kept = {}

Feed ==
  /\ read < N
  /\ Whole \/ Len(held) < Window + Reach
  /\ held' = Append(held, input[read + 1])
  /\ read' = read + 1
  /\ UNCHANGED <<input, out>>

Emit ==
  /\ ~Whole
  /\ Len(held) = Window + Reach
  /\ LET c == IF Carry THEN SafeCut(held) ELSE Window
         part == IF Carry THEN SubSeq(Scrub(held), 1, c) ELSE Scrub(SubSeq(held, 1, c))
     IN /\ out' = out \o part
        /\ held' = SubSeq(held, c + 1, Len(held))
  /\ UNCHANGED <<input, read>>

Close ==
  /\ read = N
  /\ held /= <<>>
  /\ out' = out \o Scrub(held)
  /\ held' = <<>>
  /\ UNCHANGED <<input, read>>

Start ==
  /\ next <= MaxIds
  /\ Cardinality(open) < MaxOpen
  /\ open' = open \cup {next}
  /\ kept' = kept \cup {next}
  /\ next' = next + 1

End(s) ==
  /\ open' = open \ {s}
  /\ kept' = IF KeepsAll THEN kept ELSE kept \ {s}
  /\ UNCHANGED next

Next ==
  \/ (Feed \/ Emit \/ Close) /\ UNCHANGED soakVars
  \/ (Start \/ \E s \in open : End(s)) /\ UNCHANGED scrubVars

Spec == Init /\ [][Next]_vars

BoundedScrubWindow == Len(held) <= Window + Reach

WindowedScrubEqualsWhole == (read = N /\ held = <<>>) => out = Scrub(input)

BoundedSoakMaps == Cardinality(kept) <= MaxOpen
====
