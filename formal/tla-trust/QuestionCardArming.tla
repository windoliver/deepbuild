---------------------------- MODULE QuestionCardArming ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS ArmAfter, MaxT, MaxPrompts, Plant

Opts == {0, 1}
Off == 2
Sources == {"hardware", "synthetic"}
None == [on |-> FALSE, opt |-> 0, src |-> "hardware", id |-> 0, epoch |-> 0]
NoAnswer == [on |-> FALSE, opt |-> 0, via |-> "hardware", shown |-> 0]

VARIABLES host, state, since, still, covered, epoch, down, confirming, prompts, nextId, answer

vars == <<host, state, since, still, covered, epoch, down, confirming, prompts, nextId, answer>>

Shown == state \in {"presented", "armed"}
MayArm == ~covered
Due == since + ArmAfter

TickAt(t) == IF state = "presented" /\ MayArm /\ t >= Due THEN "armed" ELSE state

HostTimestamp(src, opt, repeat) ==
  IF Plant = "press-clock" THEN TRUE ELSE src = "hardware" /\ ~repeat /\ opt # Off

Init ==
  /\ host = 0
  /\ state = "presented"
  /\ since = 0
  /\ still = 0
  /\ covered = FALSE
  /\ epoch = 0
  /\ down = None
  /\ confirming = None
  /\ prompts = {}
  /\ nextId = 1
  /\ answer = NoAnswer

Advance ==
  /\ host < MaxT
  /\ host' = host + 1
  /\ UNCHANGED <<state, since, still, covered, epoch, down, confirming, prompts, nextId, answer>>

Tick ==
  /\ state' = TickAt(host)
  /\ state' # state
  /\ UNCHANGED <<host, since, still, covered, epoch, down, confirming, prompts, nextId, answer>>

PressDown(src, opt, t, repeat) ==
  LET ticked == IF HostTimestamp(src, opt, repeat) THEN TickAt(t) ELSE state
  IN
  /\ Shown
  /\ state' = ticked
  /\ down' = IF ~repeat /\ opt # Off /\ ticked = "armed" /\ t >= Due
               THEN [on |-> TRUE, opt |-> opt, src |-> src, id |-> 0, epoch |-> epoch]
               ELSE down
  /\ UNCHANGED <<host, since, still, covered, epoch, confirming, prompts, nextId, answer>>

PressUp(src, opt, t) ==
  LET ticked == IF HostTimestamp(src, opt, FALSE) THEN TickAt(t) ELSE state
      counts == down.on /\ opt = down.opt /\ ticked = "armed" /\ t >= Due
      trusted == down.src = "hardware" /\ src = "hardware"
      raises == counts /\ ~trusted /\ (~confirming.on \/ Plant = "no-nonce") /\ nextId <= MaxPrompts
  IN
  /\ down.on
  /\ down' = None
  /\ IF counts /\ trusted
       THEN /\ state' = "answered"
            /\ answer' = [on |-> TRUE, opt |-> down.opt, via |-> "hardware", shown |-> down.opt]
            /\ confirming' = None
            /\ UNCHANGED <<prompts, nextId>>
       ELSE IF raises
         THEN /\ state' = ticked
              /\ confirming' = [on |-> TRUE, opt |-> down.opt, src |-> src, id |-> nextId, epoch |-> epoch]
              /\ prompts' = prompts \cup {[id |-> nextId, opt |-> down.opt]}
              /\ nextId' = nextId + 1
              /\ UNCHANGED answer
         ELSE /\ state' = ticked
              /\ UNCHANGED <<confirming, prompts, nextId, answer>>
  /\ UNCHANGED <<host, since, still, covered, epoch>>

Answers(p) == confirming.on /\ (confirming.id = p.id \/ Plant = "no-nonce")

OSConfirmed(p) ==
  /\ p \in prompts
  /\ prompts' = prompts \ {p}
  /\ IF Answers(p) /\ Shown /\ MayArm
       THEN /\ state' = "answered"
            /\ answer' = [on |-> TRUE, opt |-> confirming.opt, via |-> "os", shown |-> p.opt]
            /\ confirming' = None
       ELSE /\ confirming' = IF Answers(p) THEN None ELSE confirming
            /\ UNCHANGED <<state, answer>>
  /\ UNCHANGED <<host, since, still, covered, epoch, down, nextId>>

OSCancelled(p) ==
  /\ p \in prompts
  /\ prompts' = prompts \ {p}
  /\ confirming' = IF Answers(p) THEN None ELSE confirming
  /\ UNCHANGED <<host, state, since, still, covered, epoch, down, nextId, answer>>

Disturbed ==
  /\ epoch' = epoch + 1
  /\ still' = host
  /\ IF Shown /\ Plant # "no-rearm"
       THEN /\ state' = "presented"
            /\ since' = host
            /\ down' = None
            /\ confirming' = None
       ELSE UNCHANGED <<state, since, down, confirming>>

MovedOrChanged ==
  /\ epoch < 2
  /\ Disturbed
  /\ UNCHANGED <<host, covered, prompts, nextId, answer>>

Covered(c) ==
  /\ epoch < 2
  /\ c # covered
  /\ covered' = c
  /\ Disturbed
  /\ UNCHANGED <<host, prompts, nextId, answer>>

Next ==
  \/ Advance
  \/ Tick
  \/ \E src \in Sources, opt \in Opts \cup {Off}, t \in 0..MaxT, repeat \in BOOLEAN :
       /\ src = "hardware" => t = host
       /\ PressDown(src, opt, t, repeat)
  \/ \E src \in Sources, opt \in Opts \cup {Off}, t \in 0..MaxT :
       /\ src = "hardware" => t = host
       /\ PressUp(src, opt, t)
  \/ \E p \in prompts : OSConfirmed(p) \/ OSCancelled(p)
  \/ MovedOrChanged
  \/ \E c \in BOOLEAN : Covered(c)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ host \in 0..MaxT
  /\ state \in {"presented", "armed", "answered"}
  /\ covered \in BOOLEAN
  /\ nextId \in 1..(MaxPrompts + 1)

NoEarlyArmingBeforeRealHostTime == state = "armed" => host >= Due

NoArmedWhileMovedOrCovered ==
  /\ state = "armed" => ~covered /\ host >= still + ArmAfter
  /\ Shown /\ down.on => down.epoch = epoch
  /\ Shown /\ confirming.on => confirming.epoch = epoch

NoConfusedDeputyOptionSwap == answer.on /\ answer.via = "os" => answer.opt = answer.shown

=============================================================================
