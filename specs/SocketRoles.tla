---------------------------- MODULE SocketRoles ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS
  RefuseInternal,
  AppOwnToken,
  MaxConns

Holders == {"app", "agent"}
Roles == {"cli", "app", "hook"}
Tokens == {"control", "apptoken", "none"}
Internal == {"command", "outside", "spec", "stand_ins"}
Unhooking == {"outside"}

Holds(h) == IF h = "app" THEN {"control", "apptoken", "none"} ELSE {"control", "none"}

Hello(role, token) ==
  CASE role = "hook" -> "hook"
    [] role = "cli" -> IF token = "control" THEN "cli" ELSE "refused"
    [] role = "app" -> IF token = "apptoken" \/ (~AppOwnToken /\ token = "control") THEN "app" ELSE "refused"

CallsRunStart == {"cli", "app"}

VARIABLES conns, spawns, approved

vars == <<conns, spawns, approved>>

Spawn == [by : {"rpc", "gate"}, holder : Holders \cup {"hub"}, sandboxed : BOOLEAN, checked : BOOLEAN]

TypeOK ==
  /\ conns \subseteq [holder : Holders, said : Roles, token : Tokens, role : Roles \cup {"refused"}]
  /\ spawns \subseteq Spawn
  /\ approved \in BOOLEAN

Init ==
  /\ conns = {}
  /\ spawns = {}
  /\ approved = FALSE

Open(h, r, t) ==
  /\ Cardinality(conns) < MaxConns
  /\ t \in Holds(h)
  /\ conns' = conns \cup {[holder |-> h, said |-> r, token |-> t, role |-> Hello(r, t)]}
  /\ UNCHANGED <<spawns, approved>>

RunStart(c, f) ==
  /\ c.role \in CallsRunStart
  /\ IF RefuseInternal /\ f \cap Internal # {}
       THEN UNCHANGED spawns
       ELSE spawns' = spawns \cup {[by |-> "rpc", holder |-> c.holder, sandboxed |-> f \cap Unhooking = {}, checked |-> FALSE]}
  /\ UNCHANGED <<conns, approved>>

Approve ==
  /\ ~approved
  /\ approved' = TRUE
  /\ UNCHANGED <<conns, spawns>>

GateRun ==
  /\ spawns' = spawns \cup {[by |-> "gate", holder |-> "hub", sandboxed |-> ~approved, checked |-> approved]}
  /\ UNCHANGED <<conns, approved>>

Next ==
  \/ \E h \in Holders, r \in Roles, t \in Tokens : Open(h, r, t)
  \/ \E c \in conns, f \in SUBSET Internal : RunStart(c, f)
  \/ Approve
  \/ GateRun

Spec == Init /\ [][Next]_vars

NoUnhookedExec == \A s \in spawns : ~s.sandboxed => (s.by = "gate" /\ s.checked)

AppRoleSeparated ==
  \A c \in conns : c.role = "app" => (c.token = "apptoken" /\ c.holder = "app")
=============================================================================
