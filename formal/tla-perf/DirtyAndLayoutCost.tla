---- MODULE DirtyAndLayoutCost ----
EXTENDS Naturals, FiniteSets

CONSTANTS N, K, MaxEdits, Planted

Items == 1..K
Parent(i) == i \div 2
RECURSIVE Ancestors(_)
Ancestors(i) == IF Parent(i) = 0 THEN {} ELSE {Parent(i)} \cup Ancestors(Parent(i))

Classes == {"transform", "geometry", "shading", "presence", "text"}
LaysOut == {"geometry", "presence", "text"}
Skipped == IF "skip-text" \in Planted THEN {"geometry", "presence"} ELSE LaysOut

VARIABLES edits, stamped, wrote, laid, diffVisited, jsonClones, taffyNodesBuilt

vars == <<edits, stamped, wrote, laid, diffVisited, jsonClones, taffyNodesBuilt>>

Init ==
  /\ edits = 0
  /\ stamped = {}
  /\ wrote = [i \in Items |-> 0]
  /\ laid = [i \in Items |-> 0]
  /\ diffVisited = 0
  /\ jsonClones = 0
  /\ taffyNodesBuilt = 0

Edit(i, c) ==
  /\ edits < MaxEdits
  /\ stamped = {}
  /\ stamped' = {<<i, c>>}
  /\ wrote' = IF c \in LaysOut THEN [wrote EXCEPT ![i] = edits + 1] ELSE wrote
  /\ edits' = edits + 1
  /\ UNCHANGED <<laid, diffVisited, jsonClones, taffyNodesBuilt>>

Marked == stamped \cup UNION {{<<a, s[2]>> : a \in Ancestors(s[1])} : s \in stamped}

Restyled == {s[1] : s \in {t \in stamped : t[2] \in Skipped}}

Frame ==
  /\ stamped # {}
  /\ diffVisited' = IF "full-diff" \in Planted THEN N ELSE Cardinality(Marked)
  /\ jsonClones' = IF "clone-items" \in Planted THEN 1 ELSE 0
  /\ taffyNodesBuilt' = IF "fresh-tree" \in Planted THEN N ELSE Cardinality(Restyled)
  /\ laid' = IF "fresh-tree" \in Planted THEN wrote
             ELSE [i \in Items |-> IF i \in Restyled THEN wrote[i] ELSE laid[i]]
  /\ stamped' = {}
  /\ UNCHANGED <<edits, wrote>>

Next ==
  \/ \E i \in Items, c \in Classes : Edit(i, c)
  \/ Frame

Spec == Init /\ [][Next]_vars

DirtyDiffIsODirty == diffVisited <= 4

LayoutIsRetained == taffyNodesBuilt <= 8

ZeroFullMapClones == jsonClones = 0

RetainedMatchesFresh == stamped = {} => laid = wrote

====
