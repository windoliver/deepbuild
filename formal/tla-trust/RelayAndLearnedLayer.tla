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

VARIABLES part, changes, seat, status, outbox, forwarded, starts, ended, delivered, lost, refusedOpen

relayVars == <<seat, status, outbox, forwarded, starts, ended, delivered, lost, refusedOpen>>
vars == <<part, changes, relayVars>>

Conns == {"c1", "c2", "c3"}
Seats == {0, 1}
Cap == 2
None == "none"

SeatChecked == TRUE
StartBlocksJoin == TRUE
OutboxBounded == TRUE
ForwardsHonest == TRUE
SeatsOpenBeforeStart == TRUE
Off == FALSE

RelayInit ==
  /\ seat = [s \in Seats |-> None]
  /\ status = [c \in Conns |-> "new"]
  /\ outbox = [c \in Conns |-> 0]
  /\ forwarded = FALSE
  /\ starts = 0
  /\ ended = FALSE
  /\ delivered = {}
  /\ lost = FALSE
  /\ refusedOpen = FALSE

Init == part \in {"learned", "relay"} /\ changes = <<>> /\ RelayInit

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

LearnedNext == part = "learned" /\ (Propose \/ Cite) /\ UNCHANGED <<part, relayVars>>

SeatOf(c) == CHOOSE s \in Seats : seat[s] = c

Send(to, st, sb) ==
  LET over == IF OutboxBounded THEN {c \in to : outbox[c] + 1 > Cap} ELSE {}
  IN /\ outbox' = [c \in Conns |-> IF c \in over THEN 0 ELSE IF c \in to THEN outbox[c] + 1 ELSE outbox[c]]
     /\ status' = [c \in Conns |-> IF c \in over THEN "gone" ELSE st[c]]
     /\ seat' = [s \in Seats |-> IF sb[s] \in over THEN None ELSE sb[s]]
     /\ ended' = (ended \/ \A s \in Seats : seat'[s] = None)

Join(c) ==
  /\ status[c] = "new"
  /\ ~ended
  /\ LET free == {s \in Seats : seat[s] = None}
         open == free # {} /\ ~forwarded /\ ~(StartBlocksJoin /\ starts > 0) /\ SeatsOpenBeforeStart
     IN IF open
        THEN LET s == CHOOSE x \in free : \A y \in free : x <= y
                 sb == [seat EXCEPT ![s] = c]
                 full == \A x \in Seats : sb[x] # None
             IN /\ Send(IF full THEN {sb[x] : x \in Seats} ELSE {c}, [status EXCEPT ![c] = "seated"], sb)
                /\ starts' = IF full THEN starts + 1 ELSE starts
                /\ UNCHANGED refusedOpen
        ELSE /\ status' = [status EXCEPT ![c] = "refused"]
             /\ refusedOpen' = (refusedOpen \/ (free # {} /\ ~forwarded /\ starts = 0))
             /\ UNCHANGED <<seat, outbox, starts, ended>>
  /\ UNCHANGED <<forwarded, delivered, lost>>

Frame(c, p) ==
  /\ status[c] = "seated"
  /\ LET from == SeatOf(c)
         to == {seat[s] : s \in Seats \ {from}} \ {None}
     IN IF ForwardsHonest /\ (p = from \/ ~SeatChecked)
        THEN /\ Send(to, status, seat)
             /\ forwarded' = TRUE
             /\ delivered' = IF to = {} THEN delivered ELSE delivered \cup {[player |-> p, from |-> from]}
             /\ UNCHANGED lost
        ELSE /\ lost' = (lost \/ p = from)
             /\ UNCHANGED <<seat, status, outbox, ended, forwarded, delivered>>
  /\ UNCHANGED <<starts, refusedOpen>>

Read(c) ==
  /\ status[c] = "seated"
  /\ outbox[c] > 0
  /\ outbox' = [outbox EXCEPT ![c] = @ - 1]
  /\ UNCHANGED <<seat, status, forwarded, starts, ended, delivered, lost, refusedOpen>>

Leave(c) ==
  /\ status[c] = "seated"
  /\ LET sb == [s \in Seats |-> IF seat[s] = c THEN None ELSE seat[s]]
     IN Send({sb[s] : s \in Seats} \ {None}, [status EXCEPT ![c] = "gone"], sb)
  /\ UNCHANGED <<forwarded, starts, delivered, lost, refusedOpen>>

RelayNext ==
  /\ part = "relay"
  /\ \E c \in Conns : Join(c) \/ Read(c) \/ Leave(c) \/ \E p \in Seats : Frame(c, p)
  /\ UNCHANGED <<part, changes>>

Next == LearnedNext \/ RelayNext

Spec == Init /\ [][Next]_vars

NoUnvouchedOutsideInSlice == \A i \in DOMAIN changes : (changes[i].target = "slice" /\ changes[i].state = "applied") => (changes[i].taint => changes[i].promoted)

LooseningHeld == \A i \in DOMAIN changes : changes[i].state = "applied" => changes[i].flag = "none"

CheckOutputCounts == \A i \in DOMAIN changes : (changes[i].firsthand /\ changes[i].flag = "none") => changes[i].state = "applied"

NoSeatSpoofing == \A f \in delivered : f.player = f.from

StartAtMostOnce == starts <= 1

BoundedRelayOutbox == \A c \in Conns : outbox[c] <= Cap

HonestFramesForwarded == ~lost

OpenSeatsTaken == ~refusedOpen

====
