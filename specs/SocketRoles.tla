---------------------------- MODULE SocketRoles ----------------------------
(* The hub socket's roles and run.start (#3914), as packages/hub/src/server.ts *)
(* and hub-control.ts serve them.                                              *)
(*                                                                             *)
(* Two holders of credentials reach the socket: the app, holding app/hub.token *)
(* and the control token, and a process in an agent's tree, holding the       *)
(* control token only, since no run and no deep command reads app/hub.token.  *)
(* Each opens connections and says hello as cli, app or hook with a token it  *)
(* holds; a served connection calls run.start with any subset of the fields   *)
(* the gate's own runs use (command, outside, spec, stand_ins). The gate      *)
(* itself starts runs outside the sandbox only for a check you approved.      *)
(*                                                                             *)
(* A spawn is unhooked when it runs outside the sandbox: a command check or an *)
(* outside run, untraced by deep-hook.                                         *)
(*                                                                             *)
(* RefuseInternal is hub-control.ts's run.start refusing command, outside,    *)
(* spec and stand_ins with denied; AppOwnToken is server.ts's hello taking    *)
(* app/hub.token for "app". SocketRoles.designed.cfg sets both, as main does; *)
(* each other .cfg plants one wrong program, and TLC must find its invariant  *)
(* violated: run-start-outside (the base's run.start, forwarding params) for  *)
(* NoUnhookedExec, app-control-token (the base's hello) for AppRoleSeparated. *)
(* Not modelled: the test.run seam, which a hub serves only when started with *)
(* DEEP_HUB_TEST_RUN=1, and a network person's hello, which serves no app.    *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  RefuseInternal,  \* run.start over the socket refuses the gate's fields
  AppOwnToken,     \* hello "app" takes only app/hub.token
  MaxConns         \* connections opened in a behavior

Holders == {"app", "agent"}
Roles == {"cli", "app", "hook"}
Tokens == {"control", "apptoken", "none"}
Internal == {"command", "outside", "spec", "stand_ins"}
Unhooking == {"command", "outside"}

Holds(h) == IF h = "app" THEN {"control", "apptoken", "none"} ELSE {"control", "none"}

\* The hub's hello: which role a hello with a token is served as, or "refused".
Hello(role, token) ==
  CASE role = "hook" -> "hook"
    [] role = "cli" -> IF token = "control" THEN "cli" ELSE "refused"
    [] role = "app" -> IF token = "apptoken" \/ (~AppOwnToken /\ token = "control") THEN "app" ELSE "refused"

\* Roles that may call run.start (server.ts's method table).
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

\* run.start over the socket with the fields f: refused, or a run, in the
\* sandbox unless f asks for a command check or an outside run.
RunStart(c, f) ==
  /\ c.role \in CallsRunStart
  /\ IF RefuseInternal /\ f \cap Internal # {}
       THEN UNCHANGED spawns
       ELSE spawns' = spawns \cup {[by |-> "rpc", holder |-> c.holder, sandboxed |-> f \cap Unhooking = {}, checked |-> FALSE]}
  /\ UNCHANGED <<conns, approved>>

\* You approve an outside check, on the trusted path, never over run.start.
Approve ==
  /\ ~approved
  /\ approved' = TRUE
  /\ UNCHANGED <<conns, spawns>>

\* The gate runs a check: outside the sandbox only once you approved it.
GateRun ==
  /\ spawns' = spawns \cup {[by |-> "gate", holder |-> "hub", sandboxed |-> ~approved, checked |-> approved]}
  /\ UNCHANGED <<conns, approved>>

Next ==
  \/ \E h \in Holders, r \in Roles, t \in Tokens : Open(h, r, t)
  \/ \E c \in conns, f \in SUBSET Internal : RunStart(c, f)
  \/ Approve
  \/ GateRun

Spec == Init /\ [][Next]_vars

\* Every spawn outside the sandbox is the gate's run of a check you approved.
NoUnhookedExec == \A s \in spawns : ~s.sandboxed => (s.by = "gate" /\ s.checked)

\* A connection is served as app only on app/hub.token, so a holder of the
\* control token alone is never the app.
AppRoleSeparated ==
  \A c \in conns : c.role = "app" => (c.token = "apptoken" /\ c.holder = "app")
=============================================================================
