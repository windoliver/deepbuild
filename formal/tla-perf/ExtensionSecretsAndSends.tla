---- MODULE ExtensionSecretsAndSends ----
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Lock, DurableCap, Recheck, Filter, Pin

Callers == {"c1", "c2", "c3"}
Keys == {"k1", "k2", "k3"}
Cap == 2
None == "none"
Addresses == {"public", "loopback", "private"}
Blocked == {"loopback", "private"}

VARIABLES
  notice, key, sent, holder, memCount, restarted,
  send, granted, revokedWhileWaiting, http,
  resolved, pinned, connected

vars == <<notice, key, sent, holder, memCount, restarted, send, granted, revokedWhileWaiting, http, resolved, pinned, connected>>

Count(k) == Cardinality({i \in 1..Len(sent) : sent[i] = k})
Seen(k) == \E i \in 1..Len(sent) : sent[i] = k
CapCount == IF DurableCap THEN Len(sent) ELSE memCount

Init ==
  /\ notice = [c \in Callers |-> "idle"]
  /\ key = [c \in Callers |-> None]
  /\ sent = <<>>
  /\ holder = None
  /\ memCount = 0
  /\ restarted = FALSE
  /\ send = "asking"
  /\ granted = TRUE
  /\ revokedWhileWaiting = FALSE
  /\ http = FALSE
  /\ resolved = {}
  /\ pinned = None
  /\ connected = None

NoticeVars == <<notice, key, sent, holder, memCount, restarted>>
SendVars == <<send, granted, revokedWhileWaiting, http>>
FetchVars == <<resolved, pinned, connected>>

Check(c) ==
  /\ notice[c] = "idle"
  /\ ~Lock \/ holder = None
  /\ \E k \in Keys :
       /\ key' = [key EXCEPT ![c] = k]
       /\ notice' = [notice EXCEPT ![c] = IF Seen(k) \/ CapCount >= Cap THEN "done" ELSE "checked"]
       /\ holder' = IF Lock /\ ~Seen(k) /\ CapCount < Cap THEN c ELSE holder
  /\ UNCHANGED <<sent, memCount, restarted, SendVars, FetchVars>>

Emit(c) ==
  /\ notice[c] = "checked"
  /\ sent' = Append(sent, key[c])
  /\ memCount' = memCount + 1
  /\ notice' = [notice EXCEPT ![c] = "done"]
  /\ holder' = IF holder = c THEN None ELSE holder
  /\ UNCHANGED <<key, restarted, SendVars, FetchVars>>

Restart ==
  /\ ~restarted
  /\ restarted' = TRUE
  /\ memCount' = 0
  /\ holder' = None
  /\ notice' = [c \in Callers |-> IF notice[c] = "checked" THEN "done" ELSE notice[c]]
  /\ UNCHANGED <<key, sent, SendVars, FetchVars>>

AnswerYes ==
  /\ send = "asking"
  /\ send' = "answered"
  /\ UNCHANGED <<granted, revokedWhileWaiting, http, NoticeVars, FetchVars>>

RecheckGrant ==
  /\ send = "answered"
  /\ send' = IF ~Recheck \/ granted THEN "checked" ELSE "refused"
  /\ UNCHANGED <<granted, revokedWhileWaiting, http, NoticeVars, FetchVars>>

Claim ==
  /\ send = "checked"
  /\ send' = "claimed"
  /\ UNCHANGED <<granted, revokedWhileWaiting, http, NoticeVars, FetchVars>>

Post ==
  /\ send = "claimed"
  /\ send' = "posted"
  /\ http' = TRUE
  /\ UNCHANGED <<granted, revokedWhileWaiting, NoticeVars, FetchVars>>

Revoke ==
  /\ granted
  /\ granted' = FALSE
  /\ revokedWhileWaiting' = (send \in {"asking", "answered"})
  /\ UNCHANGED <<send, http, NoticeVars, FetchVars>>

Resolve ==
  /\ resolved = {} /\ connected = None
  /\ \E answer \in (SUBSET Addresses) \ {{}} :
       IF Filter /\ answer \cap Blocked # {}
       THEN /\ connected' = "refused" /\ UNCHANGED <<resolved, pinned>>
       ELSE /\ resolved' = answer
            /\ pinned' = CHOOSE a \in answer : TRUE
            /\ UNCHANGED connected
  /\ UNCHANGED <<NoticeVars, SendVars>>

Connect ==
  /\ resolved # {} /\ connected = None
  /\ \E a \in Addresses :
       /\ Pin => a = pinned
       /\ connected' = a
  /\ UNCHANGED <<resolved, pinned, NoticeVars, SendVars>>

Next ==
  \/ \E c \in Callers : Check(c) \/ Emit(c)
  \/ Restart
  \/ AnswerYes \/ RecheckGrant \/ Claim \/ Post \/ Revoke
  \/ Resolve \/ Connect

Spec == Init /\ [][Next]_vars

NoticeAtMostOnce == \A k \in Keys : Count(k) <= 1
NoticeCapHolds == Len(sent) <= Cap
NoSendAfterGrantRevoked == revokedWhileWaiting => ~http
NoPrivateIpSSRF == connected \notin Blocked
====
