---- MODULE CrossSurfaceConsistency ----
EXTENDS Naturals, FiniteSets

CONSTANTS CountGivesWayToNotice, StaysWindowless, BannerWhileFocused, BannerAndPhone

MaxAsks == 2
Pages == {"list", "own", "other"}
Settings == {"allowed", "denied"}
Routes == {"window", "banner", "phone"}

VARIABLES open, hub, setting, window, focused, page, title, alerts, last

vars == <<open, hub, setting, window, focused, page, title, alerts, last>>

Title(n, h, s) ==
  IF h = "down" THEN [shows |-> "unreachable", n |-> 0]
  ELSE IF CountGivesWayToNotice /\ s = "denied" THEN [shows |-> "notice", n |-> 0]
  ELSE [shows |-> "count", n |-> n]

Alert(f, p, s) ==
  [focused |-> f,
   routes |->
     IF f
       THEN IF BannerWhileFocused /\ p # "own" /\ s = "allowed" THEN {"window", "banner"} ELSE {"window"}
       ELSE IF s = "allowed"
         THEN IF BannerAndPhone THEN {"banner", "phone"} ELSE {"banner"}
         ELSE {}]

Init ==
  /\ open = 0
  /\ hub = "up"
  /\ setting = "allowed"
  /\ window = "open"
  /\ focused = TRUE
  /\ page = "list"
  /\ title = Title(0, "up", "allowed")
  /\ alerts = <<>>
  /\ last = "none"

RaiseAsk ==
  /\ open < MaxAsks
  /\ open' = open + 1
  /\ alerts' = [i \in 1..(open + 1) |-> IF i <= open THEN alerts[i] ELSE Alert(focused, page, setting)]
  /\ title' = Title(open + 1, hub, setting)
  /\ last' = "raise"
  /\ UNCHANGED <<hub, setting, window, focused, page>>

AnswerAsk ==
  /\ open > 0
  /\ open' = open - 1
  /\ alerts' = [i \in 1..(open - 1) |-> alerts[i + 1]]
  /\ title' = Title(open - 1, hub, setting)
  /\ last' = "answer"
  /\ UNCHANGED <<hub, setting, window, focused, page>>

SetNotifications(s) ==
  /\ setting' = s
  /\ title' = Title(open, hub, s)
  /\ last' = "setting"
  /\ UNCHANGED <<open, hub, window, focused, page, alerts>>

SetHub(h) ==
  /\ hub' = h
  /\ title' = Title(open, h, setting)
  /\ last' = "hub"
  /\ UNCHANGED <<open, setting, window, focused, page, alerts>>

Blur ==
  /\ focused' = FALSE
  /\ last' = "blur"
  /\ UNCHANGED <<open, hub, setting, window, page, title, alerts>>

CloseWindow ==
  /\ window' = "closed"
  /\ focused' = FALSE
  /\ last' = "close"
  /\ UNCHANGED <<open, hub, setting, page, title, alerts>>

ShowPage(p) ==
  /\ window = "open"
  /\ focused' = TRUE
  /\ page' = p
  /\ last' = "show"
  /\ UNCHANGED <<open, hub, setting, window, title, alerts>>

ClickMenubar ==
  /\ IF StaysWindowless
       THEN UNCHANGED <<window, focused, page>>
       ELSE /\ window' = "open"
            /\ focused' = TRUE
            /\ page' = IF open > 0 THEN "own" ELSE page
  /\ last' = "click"
  /\ UNCHANGED <<open, hub, setting, title, alerts>>

Next ==
  \/ RaiseAsk
  \/ AnswerAsk
  \/ \E s \in Settings : SetNotifications(s)
  \/ \E h \in {"up", "down"} : SetHub(h)
  \/ Blur
  \/ CloseWindow
  \/ \E p \in Pages : ShowPage(p)
  \/ ClickMenubar

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ open \in 0..MaxAsks
  /\ hub \in {"up", "down"}
  /\ setting \in Settings
  /\ window \in {"open", "closed"}
  /\ focused \in BOOLEAN
  /\ page \in Pages
  /\ \A i \in DOMAIN alerts : alerts[i].routes \subseteq Routes
  /\ focused => window = "open"

MenubarAlwaysShowsCount ==
  /\ hub = "up" => title = [shows |-> "count", n |-> open]
  /\ hub = "down" => title.shows = "unreachable"
  /\ last = "click" => (window = "open" /\ focused /\ (open > 0 => page = "own"))

AtMostOneInterrupt ==
  \A i \in DOMAIN alerts :
    /\ Cardinality(alerts[i].routes) <= 1
    /\ alerts[i].focused => alerts[i].routes = {"window"}
====
