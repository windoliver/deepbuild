---- MODULE RelayAndLearnedLayer ----
EXTENDS Integers, Sequences

CONSTANTS BashFetchOutside, ReadPathOutside, BashLocalOutside, InheritOnCite, Switches, MaxChanges

Kinds == {"webfetch", "grep", "bash-fetch", "bash-local", "read-inside", "read-outside"}
Flags == {"none", "insecure", "curl-k", "git-sslverify-false", "npm-strict-ssl-false", "pip-trusted-host", "no-verify", "pythonhttpsverify-0", "cargo-check-revoke-false"}

Untrusted(k) == k \in {"webfetch", "bash-fetch", "read-outside"}
FirstHand(k) == k \in {"bash-local", "read-inside"}

Classified(k) ==
  CASE k = "webfetch" -> TRUE
    [] k = "grep" -> TRUE
    [] k = "bash-fetch" -> BashFetchOutside
    [] k = "read-outside" -> ReadPathOutside
    [] k = "bash-local" -> BashLocalOutside
    [] OTHER -> FALSE

Targets == {"wiki", "slice"}

Judged(target, outside, promoted, flag) ==
  IF target = "slice" /\ outside /\ ~promoted THEN "refused"
  ELSE IF flag \in Switches THEN "held"
  ELSE "applied"

VARIABLES changes

Init == changes = <<>>

New(target, outside, taint, firsthand, flag, promoted) ==
  [target |-> target, outside |-> outside, taint |-> taint, firsthand |-> firsthand, flag |-> flag, promoted |-> promoted,
   state |-> Judged(target, outside, promoted, flag)]

Propose ==
  /\ Len(changes) < MaxChanges
  /\ \E t \in Targets, k \in Kinds, f \in Flags, p \in BOOLEAN :
       changes' = Append(changes, New(t, Classified(k), Untrusted(k), FirstHand(k), f, p))

Cite ==
  /\ Len(changes) < MaxChanges
  /\ \E t \in Targets, j \in DOMAIN changes, f \in Flags, p \in BOOLEAN :
       LET c == changes[j]
           rests == c.outside /\ ~c.promoted
       IN /\ c.state = "applied"
          /\ changes' = Append(changes, New(t, InheritOnCite /\ rests, c.taint /\ ~c.promoted, c.firsthand, f, p))

Next == Propose \/ Cite

Spec == Init /\ [][Next]_changes

NoUnvouchedOutsideInSlice == \A i \in DOMAIN changes : (changes[i].target = "slice" /\ changes[i].state = "applied") => (changes[i].taint => changes[i].promoted)

LooseningHeld == \A i \in DOMAIN changes : changes[i].state = "applied" => changes[i].flag = "none"

CheckOutputCounts == \A i \in DOMAIN changes : (changes[i].firsthand /\ changes[i].flag = "none") => changes[i].state = "applied"

====
