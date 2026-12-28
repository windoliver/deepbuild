---- MODULE UniversalTypeBox ----
EXTENDS Naturals

CONSTANTS KeepUntilAccepted, HintOnReturn, VerbFromRoute, Routing, OpenDrafted

Pages == {"ask", "session", "project", "none"}
Kinds == {"change", "task", "known-link", "unknown-link", "question"}
Words == {1, 2}

Route(p, k) ==
  CASE p = "ask" -> "answer"
    [] p = "session" -> "steer"
    [] k = "change" -> "draft"
    [] k = "known-link" -> "open"
    [] k = "unknown-link" -> "say"
    [] k = "question" -> "read"
    [] OTHER -> "project"

Verb(r) ==
  CASE r = "answer" -> "Answer"
    [] r = "steer" -> "Steer"
    [] r = "draft" -> "Draft change"
    [] r = "open" -> "Open project"
    [] r = "say" -> "Add repo"
    [] r = "read" -> "Ask DeepBuild"
    [] OTHER -> "New project"

SentTo(p, k) ==
  CASE Routing = "ask-starts-work" /\ p = "ask" -> "project"
    [] Routing = "session-not-steered" /\ p = "session" -> IF k = "change" THEN "draft" ELSE "project"
    [] Routing = "rule-as-new-project" /\ p = "project" /\ k = "change" -> "project"
    [] Routing = "link-as-new-project" /\ p \in {"project", "none"} /\ k \in {"known-link", "unknown-link"} -> "project"
    [] Routing = "question-starts-work" /\ p \in {"project", "none"} /\ k = "question" -> "project"
    [] OTHER -> Route(p, k)

Shown(p, k) ==
  IF VerbFromRoute THEN Verb(Route(p, k))
  ELSE IF p = "ask" THEN "Answer" ELSE "Send"

None == [w |-> 0, k |-> "task", page |-> "none", to |-> "none"]

VARIABLES page, card, hub, draft, kind, typed, accepted, pending, label, key, drafted

vars == <<page, card, hub, draft, kind, typed, accepted, pending, label, key, drafted>>

Init ==
  /\ page \in Pages
  /\ card = "unarmed"
  /\ hub \in {"up", "down"}
  /\ draft = 0
  /\ kind = "task"
  /\ typed = {}
  /\ accepted = {}
  /\ pending = None
  /\ label = Shown(page, "task")
  /\ key = "none"
  /\ drafted = FALSE

Request == [w |-> draft, k |-> kind, page |-> page, to |-> SentTo(page, kind)]
Kept == IF KeepUntilAccepted THEN draft ELSE 0

Open(p) ==
  /\ pending = None
  /\ page' = p
  /\ card' = "unarmed"
  /\ label' = Shown(p, kind)
  /\ key' = "none"
  /\ drafted' = FALSE
  /\ UNCHANGED <<hub, draft, kind, typed, accepted, pending>>

Arm ==
  /\ card' = IF card = "armed" THEN "unarmed" ELSE "armed"
  /\ UNCHANGED <<page, hub, draft, kind, typed, accepted, pending, label, key, drafted>>

HubMoves ==
  /\ hub' = IF hub = "up" THEN "down" ELSE "up"
  /\ UNCHANGED <<page, card, draft, kind, typed, accepted, pending, label, key, drafted>>

Type(w, k) ==
  /\ pending = None
  /\ draft = 0
  /\ w \notin typed
  /\ draft' = w
  /\ kind' = k
  /\ typed' = typed \cup {w}
  /\ label' = Shown(page, k)
  /\ key' = "none"
  /\ drafted' = FALSE
  /\ UNCHANGED <<page, card, hub, accepted, pending>>

ClickSend ==
  /\ draft # 0
  /\ pending = None
  /\ key' = "none"
  /\ drafted' = FALSE
  /\ IF page = "ask" /\ card = "unarmed"
     THEN /\ draft' = Kept
          /\ UNCHANGED pending
     ELSE /\ pending' = Request
          /\ draft' = Kept
  /\ UNCHANGED <<page, card, hub, kind, typed, accepted, label>>

PressReturn ==
  /\ pending = None
  /\ drafted' = FALSE
  /\ IF page = "ask"
     THEN /\ key' = IF HintOnReturn THEN "hint" ELSE "silent"
          /\ UNCHANGED <<draft, pending>>
     ELSE /\ draft # 0
          /\ key' = "sent"
          /\ pending' = Request
          /\ draft' = Kept
  /\ UNCHANGED <<page, card, hub, kind, typed, accepted, label>>

Reply ==
  /\ pending # None
  /\ pending' = None
  /\ key' = "none"
  /\ IF hub = "down" \/ pending.to \in {"say", "read"}
     THEN /\ drafted' = FALSE
          /\ UNCHANGED <<page, card, draft, accepted, label>>
     ELSE IF pending.to = "open"
     THEN /\ accepted' = accepted \cup {pending.w}
          /\ drafted' = FALSE
          /\ page' = "project"
          /\ draft' = IF draft = pending.w THEN 0 ELSE draft
          /\ label' = Shown("project", kind)
          /\ UNCHANGED card
     ELSE /\ accepted' = accepted \cup {pending.w}
          /\ IF pending.to = "draft"
             THEN /\ drafted' = TRUE
                  /\ IF OpenDrafted
                     THEN /\ page' = "ask"
                          /\ card' = "unarmed"
                          /\ draft' = 0
                          /\ label' = Shown("ask", kind)
                     ELSE UNCHANGED <<page, card, draft, label>>
             ELSE /\ drafted' = FALSE
                  /\ draft' = IF draft = pending.w THEN 0 ELSE draft
                  /\ card' = IF pending.to = "answer" THEN "unarmed" ELSE card
                  /\ UNCHANGED <<page, label>>
  /\ UNCHANGED <<hub, kind, typed>>

Next ==
  \/ \E p \in Pages : Open(p)
  \/ Arm
  \/ HubMoves
  \/ \E w \in Words, k \in Kinds : Type(w, k)
  \/ ClickSend
  \/ PressReturn
  \/ Reply

Spec == Init /\ [][Next]_vars

NoLostDraftOnRefusalOrError == \A w \in typed : w = draft \/ w \in accepted \/ pending.w = w

NoSilentDeadKey == key # "silent"

ExplicitActionPreview == draft # 0 => label = Verb(Route(page, kind))

UniversalRouting == pending # None => pending.to = Route(pending.page, pending.k)

DraftedProposalOpensCard == drafted => page = "ask" /\ draft = 0
====
