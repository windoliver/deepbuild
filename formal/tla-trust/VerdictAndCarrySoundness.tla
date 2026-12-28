---- MODULE VerdictAndCarrySoundness ----
EXTENDS Integers, FiniteSets

CONSTANTS ApproverRule, ScopeByTest, SharedNeverCarries

Claimant == "claude-code"
Approvers == {"you", "codex", "claude-code", "ext:helper"}
Tests == {"test_A", "test_B"}
Paths == {"src/a.ts", "package-lock.json", "docs/guide.md"}
Shared == {"package-lock.json"}

DeclaredX == {"src/a.ts"}
DeclaredY == {"package-lock.json", "docs/guide.md"}
Covered == DeclaredX \cup DeclaredY
DependsX == {"src/a.ts", "package-lock.json"}
ReadsWhenObserved == {"src/a.ts"}

VARIABLES failing, waivers, observed, changed

vars == <<failing, waivers, observed, changed>>

Init ==
  /\ failing = {}
  /\ waivers = {}
  /\ observed \in BOOLEAN
  /\ changed = {}

Fail == \E t \in Tests : t \notin failing /\ failing' = failing \cup {t} /\ UNCHANGED <<waivers, observed, changed>>

Waive ==
  /\ Cardinality(waivers) < 2
  /\ \E t \in Tests, a \in Approvers : waivers' = waivers \cup {[test |-> t, by |-> a]}
  /\ UNCHANGED <<failing, observed, changed>>

Change == \E p \in Paths : p \notin changed /\ changed' = changed \cup {p} /\ UNCHANGED <<failing, waivers, observed>>

Next == Fail \/ Waive \/ Change

Spec == Init /\ [][Next]_vars

ApproverAccepted(a) == IF ApproverRule = "you" THEN a = "you" ELSE a # Claimant

Waived(t) == \E w \in waivers : ApproverAccepted(w.by) /\ (~ScopeByTest \/ w.test = t)

Reads == IF observed THEN ReadsWhenObserved ELSE {}

InputOfX(p) ==
  \/ p \in DeclaredX
  \/ (SharedNeverCarries /\ p \in Shared)
  \/ p \in Reads
  \/ p \notin Covered

CarriesX == \A p \in changed : ~InputOfX(p)

WaiverNeedsYouAndItsTest == \A t \in failing : Waived(t) => [test |-> t, by |-> "you"] \in waivers

CarryOnlyOverUnreadPaths == CarriesX => changed \cap DependsX = {}

OtherChecksFilesCarry == changed \subseteq {"docs/guide.md"} => CarriesX

YourWaiverAccepts == \A t \in failing : [test |-> t, by |-> "you"] \in waivers => Waived(t)

====
