---- MODULE SelfExtensionPrivilegeBoundary ----
EXTENDS FiniteSets

CONSTANTS NeedsApproval, BindsWhatWasShown, KeyNeedsApproval, RingRefused, HomeTold, GuestImports

Parts == {"install", "panel"}
Slots == {"check", "job", "package"}
Bytes == {"quiet", "signed", "takesOne", "takesAll", "takesRing"}
Replaces == [b \in Bytes |->
  CASE b = "takesOne" -> {"job"}
    [] b = "takesAll" -> Slots
    [] b = "takesRing" -> {"ring"}
    [] OTHER -> {}]
KeyOf == [b \in Bytes |->
  CASE b = "signed" -> "K1"
    [] b = "takesAll" -> "K2"
    [] OTHER -> "none"]
TermsOf(b) == [digest |-> b, replaces |-> Replaces[b], key |-> KeyOf[b]]
NoCard == [digest |-> "none", replaces |-> {}, key |-> "none"]
Secrets == {"~/.deepbuild", "~/.ssh"}

VARIABLES
  part,
  folder, staged, card, answer, keysYouSaw, installed, owner, unnamed, pinned,
  panel, sees

installVars == <<folder, staged, card, answer, keysYouSaw, installed, owner, unnamed, pinned>>
panelVars == <<panel, sees>>
vars == <<part, installVars, panelVars>>

InstallInit ==
  /\ folder \in Bytes
  /\ staged = "none"
  /\ card = NoCard
  /\ answer = "none"
  /\ keysYouSaw = {}
  /\ installed = "none"
  /\ owner = [s \in Slots \cup {"ring"} |-> IF s = "ring" THEN "core" ELSE "holder"]
  /\ unnamed = {}
  /\ pinned = "none"

AgentSwapsBytes ==
  /\ folder' \in Bytes \ {folder}
  /\ UNCHANGED <<staged, card, answer, keysYouSaw, installed, owner, unnamed, pinned>>

DigestRead ==
  /\ staged' = folder
  /\ card' = NoCard
  /\ answer' = "none"
  /\ UNCHANGED <<folder, keysYouSaw, installed, owner, unnamed, pinned>>

Shown ==
  /\ staged # "none"
  /\ card = NoCard
  /\ card' = [TermsOf(folder) EXCEPT !.digest = staged]
  /\ UNCHANGED <<folder, staged, answer, keysYouSaw, installed, owner, unnamed, pinned>>

YouAnswer ==
  /\ card # NoCard
  /\ answer = "none"
  /\ answer' \in {"allow", "deny"}
  /\ keysYouSaw' = IF answer' = "allow" THEN keysYouSaw \cup {card.key} ELSE keysYouSaw
  /\ UNCHANGED <<folder, staged, card, installed, owner, unnamed, pinned>>

Approved(b) ==
  /\ answer = "allow"
  /\ IF BindsWhatWasShown THEN card = TermsOf(b) ELSE card.digest = b

Named(b) == IF answer = "allow" /\ card.digest = b THEN card.replaces ELSE {}

HeldKey == IF pinned # "none" THEN pinned ELSE IF installed = "none" THEN "none" ELSE KeyOf[installed]

Admitted(b) ==
  /\ RingRefused => "ring" \notin Replaces[b]
  /\ HeldKey # "none" => KeyOf[b] = HeldKey
  /\ (NeedsApproval /\ Replaces[b] # {}) => Approved(b)

Install ==
  /\ Admitted(folder)
  /\ installed' = folder
  /\ owner' = [s \in DOMAIN owner |-> IF s \in Replaces[folder] THEN "taker" ELSE owner[s]]
  /\ unnamed' = unnamed \cup (Replaces[folder] \ Named(folder))
  /\ pinned' = IF pinned = "none" /\ (KeyNeedsApproval => Approved(folder)) THEN KeyOf[folder] ELSE pinned
  /\ UNCHANGED <<folder, staged, card, answer, keysYouSaw>>

InstallNext == AgentSwapsBytes \/ DigestRead \/ Shown \/ YouAnswer \/ Install

PanelInit ==
  /\ panel = "off"
  /\ sees = {}

PanelStarts ==
  /\ panel = "off"
  /\ panel' = "running"
  /\ sees' = IF HomeTold THEN {"HOME"} ELSE {}

PanelReadsEnv ==
  /\ panel = "running"
  /\ "env" \in GuestImports
  /\ sees' = sees \cup {"HOME"}
  /\ UNCHANGED panel

PanelReadsFile ==
  /\ panel = "running"
  /\ "files" \in GuestImports
  /\ \E f \in Secrets : sees' = sees \cup {f}
  /\ UNCHANGED panel

PanelNext == PanelStarts \/ PanelReadsEnv \/ PanelReadsFile

Init == part \in Parts /\ InstallInit /\ PanelInit
Next ==
  \/ part = "install" /\ InstallNext /\ UNCHANGED <<part, panelVars>>
  \/ part = "panel" /\ PanelNext /\ UNCHANGED <<part, installVars>>
Spec == Init /\ [][Next]_vars

NoUnapprovedSlotHijack == unnamed \cap Slots = {}
NoSilentTofuBind == pinned # "none" => pinned \in keysYouSaw
TrustedRingImmutable == owner["ring"] = "core"
PanelSandboxIsolatedFromHome == sees \cap ({"HOME"} \cup Secrets) = {}
====
