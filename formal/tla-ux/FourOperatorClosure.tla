---- MODULE FourOperatorClosure ----
EXTENDS FiniteSets, Sequences

CONSTANTS CommandKRunsCommand, DeadEndPreferences

Addresses == {"ask", "session", "project", "page", "keys"}
Commands == {"Refresh board"}
TableActions == {"Pause", "Later"}
Kept == {"Sounds"}
DeadEnds == {"Appearance", "Keys"}
Preferences == IF DeadEndPreferences THEN Kept \cup DeadEnds ELSE Kept
Ways == {"list", "commandk", "notification", "link"}

RunWords(c) == "run " \o c
PreferenceWords(p) == IF p \in Kept THEN "sounds off" ELSE ""
Drafts == {"", "words", "sounds off"} \cup {RunWords(c) : c \in Commands}

VARIABLES last, chosen, wrote, draft, card, approved, ran, shown

vars == <<last, chosen, wrote, draft, card, approved, ran, shown>>

Init ==
  /\ last = "none"
  /\ chosen = "none"
  /\ wrote = FALSE
  /\ draft = ""
  /\ card = "none"
  /\ approved = {}
  /\ ran = {}
  /\ shown = "ask"

View ==
  /\ last' = "View"
  /\ chosen' = "none"
  /\ wrote' = FALSE
  /\ UNCHANGED <<draft, card, approved, ran, shown>>

SelectAddress(a, way) ==
  /\ last' = "Select"
  /\ chosen' = a
  /\ wrote' = FALSE
  /\ shown' = a
  /\ UNCHANGED <<draft, card, approved, ran>>

SelectCommand(c) ==
  /\ last' = "Select"
  /\ chosen' = c
  /\ IF CommandKRunsCommand
       THEN /\ ran' = ran \cup {c}
            /\ wrote' = TRUE
            /\ UNCHANGED draft
       ELSE /\ draft' = RunWords(c)
            /\ wrote' = FALSE
            /\ UNCHANGED ran
  /\ UNCHANGED <<card, approved, shown>>

SelectPreference(p) ==
  /\ last' = "Select"
  /\ chosen' = p
  /\ wrote' = FALSE
  /\ draft' = PreferenceWords(p)
  /\ UNCHANGED <<card, approved, ran, shown>>

Key(action, way) ==
  /\ last' = "Key"
  /\ chosen' = action
  /\ wrote' = TRUE
  /\ UNCHANGED <<draft, card, approved, ran, shown>>

TypeWords ==
  /\ last' = "Type"
  /\ chosen' = "none"
  /\ wrote' = FALSE
  /\ draft' = "words"
  /\ UNCHANGED <<card, approved, ran, shown>>

Send ==
  /\ draft # ""
  /\ last' = "Type"
  /\ chosen' = "none"
  /\ wrote' = TRUE
  /\ draft' = ""
  /\ card' = IF \E c \in Commands : draft = RunWords(c)
               THEN CHOOSE c \in Commands : draft = RunWords(c)
               ELSE card
  /\ UNCHANGED <<approved, ran, shown>>

Approve ==
  /\ card # "none"
  /\ last' = "Answer"
  /\ chosen' = card
  /\ wrote' = TRUE
  /\ approved' = approved \cup {card}
  /\ ran' = ran \cup {card}
  /\ card' = "none"
  /\ UNCHANGED <<draft, shown>>

Dismiss ==
  /\ card # "none"
  /\ last' = "Answer"
  /\ chosen' = card
  /\ wrote' = TRUE
  /\ card' = "none"
  /\ UNCHANGED <<draft, approved, ran, shown>>

Next ==
  \/ View
  \/ \E a \in Addresses, way \in Ways : SelectAddress(a, way)
  \/ \E c \in Commands : SelectCommand(c)
  \/ \E p \in Preferences : SelectPreference(p)
  \/ \E action \in TableActions, way \in {"key", "commandk"} : Key(action, way)
  \/ TypeWords
  \/ Send
  \/ Approve
  \/ Dismiss

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ last \in {"none", "View", "Select", "Answer", "Type", "Key"}
  /\ wrote \in BOOLEAN
  /\ draft \in Drafts
  /\ card \in Commands \cup {"none"}
  /\ approved \subseteq Commands
  /\ ran \subseteq Commands
  /\ shown \in Addresses

SelectIsStrictlyReadOnly ==
  /\ last = "Select" => ~wrote
  /\ ran \subseteq approved

NoDeadEndPreferences ==
  (last = "Select" /\ chosen \in Preferences) => draft # ""
====
