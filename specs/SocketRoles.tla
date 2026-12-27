---------------------------- MODULE SocketRoles ----------------------------
(* The hub socket's roles and run.start (#3914), as                          *)
(* packages/hub/src/server.ts and hub-control.ts serve them.                 *)
(*                                                                           *)
(* Two holders of credentials reach the socket: the app, holding             *)
(* app/hub.token and the control token, and a process in an agent's tree,    *)
(* holding the control token only: no run reads app/hub.token (the sandbox's *)
(* unread rule, paths.ts), and deep-hook's fail-closed rule no-control-      *)
(* token-read denies an agent's read of ~/.deepbuild/app/* by any tool. Each *)
(* opens connections and says hello as cli, app or hook with a token it      *)
(* holds; a served connection calls run.start with any subset of the fields  *)
(* the gate's own runs use (command, outside, spec, stand_ins). The gate     *)
(* itself starts runs outside the sandbox only for a check you approved.     *)
(*                                                                           *)
(* A spawn is unhooked when it runs outside the sandbox, untraced by deep-   *)
(* hook: an outside run (checks-command's own_sandbox). A command check      *)
(* without outside runs in the sandbox.                                      *)
(*                                                                           *)
(* RefuseInternal is hub-control.ts's run.start refusing command, outside,   *)
(* spec and stand_ins with denied; AppOwnToken is server.ts's hello taking   *)
(* app/hub.token for "app". SocketRoles.designed.cfg sets both, as main does *)
(* since #4148; each other .cfg plants one wrong program, and TLC must find  *)
(* its invariant violated: run-start-outside (run.start before #4148,        *)
(* forwarding its params) for NoUnhookedExec, app-control-token (the hello   *)
(* before #4148) for AppRoleSeparated.                                       *)
(*                                                                           *)
(* Not modelled: the test.run seam, which a hub serves only when started     *)
(* with DEEP_HUB_TEST_RUN=1, as acceptance helpers do and an installed hub   *)
(* never does; a run.start naming a host, which runs as you there only on a  *)
(* host you granted change_as_you on the trusted path (hosts.ts); a run's    *)
(* grant and env, which widen what a sandboxed run may read and write but    *)
(* never take it out of the sandbox, whose unread rule keeps app/hub.token   *)
(* from it whatever the grant; a network person's hello, which serves no     *)
(* app; and hook connections' own credential check, since a hook connection  *)
(* calls no method.                                                          *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  RefuseInternal,  \* run.start over the socket refuses the gate's fields
  AppOwnToken,     \* hello "app" takes only app/hub.token
  MaxConns         \* connections opened in a behavior

Holders == {"app", "agent"}
Roles == {"cli", "app", "hook"}
Tokens == {"control", "apptoken", "none"}
Internal == {"command", "outside", "spec", "stand_ins"}
Unhooking == {"outside"}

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
\* sandbox unless f asks for an outside run.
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
