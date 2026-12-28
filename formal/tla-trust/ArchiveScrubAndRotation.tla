---- MODULE ArchiveScrubAndRotation ----
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Parts, HoldHeldTail, StableFinal, Margin

Key == <<"public", "begin", "base64", "base64", "base64", "base64", "end", "public">>

Units == 10
ValueAt == 3
ValueEnd == 6
Value == ValueAt..ValueEnd
Target == 2
Lookahead == IF Margin = "reach" THEN ValueEnd - ValueAt + 1 ELSE 1

Last == [p \in Parts |-> IF p = "pem" THEN Len(Key) ELSE Units]

Min(S) == CHOOSE x \in S : \A y \in S : x <= y
Max(a, b) == IF a > b THEN a ELSE b

VARIABLES part, len, ended, pc, size, stable, endedAtStart, seen, copied, leaked, done

passVars == <<pc, size, stable, endedAtStart, seen>>
vars == <<part, len, ended, passVars, copied, leaked, done>>

Init ==
  /\ part \in Parts
  /\ len = 1
  /\ ended = FALSE
  /\ pc = "idle"
  /\ size = 0
  /\ stable = FALSE
  /\ endedAtStart = FALSE
  /\ seen = -1
  /\ copied = 0
  /\ leaked = {}
  /\ done = FALSE

Write ==
  /\ ~ended
  /\ len < Last[part]
  /\ len' = len + 1
  /\ UNCHANGED <<part, ended, passVars, copied, leaked, done>>

End ==
  /\ ~ended
  /\ ended' = TRUE
  /\ UNCHANGED <<part, len, passVars, copied, leaked, done>>

Start ==
  /\ pc = "idle"
  /\ pc' = "copying"
  /\ size' = len
  /\ stable' = (len = seen)
  /\ seen' = len
  /\ endedAtStart' = ended
  /\ UNCHANGED <<part, len, ended, copied, leaked, done>>

Mode ==
  IF endedAtStart THEN "whole"
  ELSE IF stable THEN IF StableFinal THEN "whole" ELSE "stable"
  ELSE "growing"

OpenBegin == {b \in (copied + 1)..size : Key[b] = "begin" /\ \A e \in (b + 1)..size : Key[e] # "end"}
PemOpening == IF OpenBegin # {} THEN Max(copied, Min(OpenBegin) - 1) ELSE size
Closed(i, to) == \E b \in 1..(i - 1) : Key[b] = "begin" /\ \E e \in (i + 1)..to : Key[e] = "end"
PemRaw(to, view) == {i \in (copied + 1)..to : Key[i] = "base64" /\ ~Closed(i, view)}

Masked(view) == copied < ValueAt /\ ValueEnd <= view
HeldRaw(to, view) == IF Masked(view) THEN {} ELSE Value \cap (copied + 1)..to
Inside == ValueAt <= size /\ size < ValueEnd
HeldOpening == IF Inside /\ (HoldHeldTail \/ Mode = "growing") THEN Max(copied, ValueAt - 1) ELSE size

Draining == part = "held" /\ size - copied >= Target + Lookahead

Drain ==
  LET view == copied + Target + Lookahead
      cut == copied + Target
      inside == Masked(view) /\ ValueAt <= cut /\ cut < ValueEnd
      at == IF inside THEN IF ValueAt - 1 > copied THEN ValueAt - 1 ELSE ValueEnd ELSE cut
  IN /\ copied' = at
     /\ leaked' = leaked \cup HeldRaw(at, view)
     /\ UNCHANGED <<part, len, ended, passVars, done>>

Final ==
  LET opening == IF part = "pem" THEN PemOpening ELSE HeldOpening
      to == IF Mode = "whole" THEN size ELSE opening
  IN /\ copied' = to
     /\ leaked' = leaked \cup (IF part = "pem" THEN PemRaw(to, size) ELSE HeldRaw(to, size))
     /\ done' = (done \/ endedAtStart)
     /\ pc' = "idle"
     /\ UNCHANGED <<part, len, ended, size, stable, endedAtStart, seen>>

Flush ==
  /\ pc = "copying"
  /\ IF Draining THEN Drain ELSE Final

Next == Write \/ End \/ Start \/ Flush

Spec == Init /\ [][Next]_vars

ZeroCrossPassMultilineLeak == part = "pem" => \A i \in leaked : ~Closed(i, len)

ZeroLargeSecretBoundaryLeak == (part = "held" /\ ValueEnd <= len) => leaked = {}

EndedSessionCopiedWhole == done => copied = len

====
