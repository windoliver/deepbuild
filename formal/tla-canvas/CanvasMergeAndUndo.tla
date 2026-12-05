------------------------------ MODULE CanvasMergeAndUndo ------------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Cap, Plant

None == "none"
Writers == {"alpha", "bravo", "you"}
Old == {"x", "y", "t"}
NewChild(s) == IF s = "a" THEN "na" ELSE "nb"
NewLight(s) == IF s = "a" THEN "la" ELSE "lb"
Ids == Old \cup {"na", "nb", "la", "lb"}
Mods == {"m1", "m2"}
Cores == 0..2

Base == [present |-> Old,
         parent |-> [i \in Ids |-> None],
         layer |-> [i \in Ids |-> IF i = "y" THEN "bravo" ELSE IF i = "t" THEN "you" ELSE "alpha"],
         light |-> {},
         ver |-> [i \in Ids |-> 0],
         req |-> [core |-> 0, modules |-> {}]]

Edit(op, i, j, v, m) == [op |-> op, i |-> i, j |-> j, v |-> v, m |-> m]
Edits(s) ==
       {Edit("none", None, None, 0, None)}
  \cup {Edit("parent", i, j, 0, None) : i \in Old, j \in Old}
  \cup {Edit("delete", i, None, 0, None) : i \in Old}
  \cup {Edit("child", NewChild(s), j, 0, None) : j \in Old}
  \cup {Edit("light", NewLight(s), None, 0, None)}
  \cup {Edit("core", None, None, v, None) : v \in Cores \ {0}}
  \cup {Edit("module", None, None, 0, m) : m \in Mods}
  \cup {Edit("touch", i, None, 0, None) : i \in Old}

Taken(d, w, i) == IF w = "you" THEN [d.layer EXCEPT ![i] = "you"] ELSE d.layer

Apply(d, w, e) ==
  CASE e.op = "parent" -> [d EXCEPT !.parent[e.i] = e.j, !.layer = Taken(d, w, e.i)]
    [] e.op = "delete" -> [d EXCEPT !.present = @ \ {e.i}]
    [] e.op = "child" -> [d EXCEPT !.present = @ \cup {e.i}, !.parent[e.i] = e.j, !.layer[e.i] = w]
    [] e.op = "light" -> [d EXCEPT !.present = @ \cup {e.i}, !.light = @ \cup {e.i}, !.layer[e.i] = w]
    [] e.op = "core" -> [d EXCEPT !.req.core = e.v]
    [] e.op = "module" -> [d EXCEPT !.req.modules = @ \cup {e.m}]
    [] e.op = "touch" -> [d EXCEPT !.ver[e.i] = 1, !.layer = Taken(d, w, e.i)]
    [] OTHER -> d

Absent == [parent |-> None, layer |-> None, light |-> FALSE, ver |-> 0, here |-> FALSE]
ItemOf(d, i) ==
  IF i \in d.present
  THEN [parent |-> d.parent[i], layer |-> d.layer[i], light |-> i \in d.light, ver |-> d.ver[i], here |-> TRUE]
  ELSE Absent

Clash(base, a, b) == a # b /\ b # base /\ a # base
Pick(base, a, b) == IF a = b \/ b = base THEN a ELSE b

DocOf(items, req) ==
  [present |-> {i \in Ids : items[i].here},
   parent |-> [i \in Ids |-> items[i].parent],
   layer |-> [i \in Ids |-> IF items[i].here THEN items[i].layer ELSE Base.layer[i]],
   light |-> {i \in Ids : items[i].light},
   ver |-> [i \in Ids |-> items[i].ver],
   req |-> req]

ParentOf(d, j) == IF j \in d.present THEN d.parent[j] ELSE None
RECURSIVE Up(_, _, _)
Up(d, i, k) == IF k = 0 THEN i ELSE LET p == Up(d, i, k - 1) IN IF p = None THEN None ELSE ParentOf(d, p)
Cycle(d, i) == i \in d.present /\ \E k \in 1..Cardinality(Ids) : Up(d, i, k) = i
Dangling(d, i) == i \in d.present /\ d.parent[i] # None /\ d.parent[i] \notin d.present
Over(d) == Cardinality(d.light \cap d.present) > Cap
Errors(d) ==
       {<<"cycle", i>> : i \in {i \in Ids : Cycle(d, i)}}
  \cup {<<"ref_unresolved", i>> : i \in {i \in Ids : Dangling(d, i)}}
  \cup (IF Over(d) THEN {<<"over_budget", None>>} ELSE {})

Trespass(d, w) ==
  w # "you" /\ \E i \in Ids :
     /\ ItemOf(d, i) # ItemOf(Base, i)
     /\ \/ (i \in Base.present /\ Base.layer[i] # w)
        \/ (i \in d.present /\ d.layer[i] # w)

ItemClash(a, b) == \E i \in Ids : Clash(ItemOf(Base, i), ItemOf(a, i), ItemOf(b, i))
ModuleIn(d, m) == m \in d.req.modules
ReqClash(a, b) ==
  IF Plant = "whole-requires" THEN FALSE
  ELSE \/ Clash(Base.req.core, a.req.core, b.req.core)
       \/ \E m \in Mods : Clash(ModuleIn(Base, m), ModuleIn(a, m), ModuleIn(b, m))
ReqOf(a, b) ==
  IF Plant = "whole-requires"
  THEN IF Clash(Base.req, a.req, b.req) THEN [core |-> 0, modules |-> {}] ELSE Pick(Base.req, a.req, b.req)
  ELSE [core |-> Pick(Base.req.core, a.req.core, b.req.core),
        modules |-> {m \in Mods : Pick(ModuleIn(Base, m), ModuleIn(a, m), ModuleIn(b, m))}]
Joined(a, b) == DocOf([i \in Ids |-> Pick(ItemOf(Base, i), ItemOf(a, i), ItemOf(b, i))], ReqOf(a, b))
NewErrors(a, b) == Errors(Joined(a, b)) \ (Errors(a) \cup Errors(b))

Merge(a, wa, b, wb) ==
  IF Plant # "no-owner" /\ (Trespass(a, wa) \/ Trespass(b, wb)) THEN [kind |-> "invalid", doc |-> Base]
  ELSE IF ItemClash(a, b) \/ ReqClash(a, b) THEN [kind |-> "conflict", doc |-> Base]
  ELSE IF Plant # "no-check" /\ NewErrors(a, b) # {} THEN [kind |-> "invalid", doc |-> Base]
  ELSE [kind |-> "clean", doc |-> Joined(a, b)]

VARIABLES wa, wb, ea, eb, out
vars == <<wa, wb, ea, eb, out>>

A == Apply(Base, wa, ea)
B == Apply(Base, wb, eb)

Init ==
  /\ wa \in Writers
  /\ wb \in Writers \ {wa}
  /\ ea \in Edits("a")
  /\ eb \in Edits("b")
  /\ out = [kind |-> "pending", doc |-> Base]

Next == out.kind = "pending" /\ out' = Merge(A, wa, B, wb) /\ UNCHANGED <<wa, wb, ea, eb>>

Spec == Init /\ [][Next]_vars

Clean == out.kind = "clean"
M == out.doc

TypeOK == out.kind \in {"pending", "clean", "conflict", "invalid"}

NoParentCycleInCleanMerge == Clean => \A i \in Ids : Cycle(M, i) => Cycle(A, i) \/ Cycle(B, i)
NoDanglingRefInCleanMerge == Clean => \A i \in Ids : Dangling(M, i) => Dangling(A, i) \/ Dangling(B, i)
NoBudgetOverflowInCleanMerge == Clean => (Over(M) => Over(A) \/ Over(B))
NoSilentRequiresConflictDrop ==
  Clean =>
    /\ \A s \in {A, B} : s.req.core # Base.req.core => M.req.core = s.req.core
    /\ \A s \in {A, B}, m \in Mods : ModuleIn(s, m) # ModuleIn(Base, m) => ModuleIn(M, m) = ModuleIn(s, m)
NoCrossLayerOwnershipViolation == Clean => ~Trespass(A, wa) /\ ~Trespass(B, wb)
MergeSymmetric == out.kind # "pending" => out = Merge(B, wb, A, wa)
OwnValidDisjointEditsMerge ==
  out.kind # "pending" /\ ~Trespass(A, wa) /\ ~Trespass(B, wb) /\ ~ItemClash(A, B) /\ ~ReqClash(A, B) /\ NewErrors(A, B) = {}
    => Clean
=========================================================================================
