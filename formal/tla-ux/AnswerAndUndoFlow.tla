---- MODULE AnswerAndUndoFlow ----
EXTENDS Naturals, FiniteSets

CONSTANTS FixedCardHeight, CardReclaimsFocus, ReceiptStalls, UndoCardOnly

Asks == 1..3
Rollback == {1}
Windows == {600, 960}
TitleBar == 28
BoxTall == 56
HeaderTall == 64
FooterTall == 200
FixedLeast == 560
ArmAfter == 1
Keep == 3
HoldTicks == 2
Places == {"card", "box", "list"}
Cards == {"presented", "armed", "receipt"}

PageTall(w) == w - TitleBar
CardTall == IF FixedCardHeight THEN FixedLeast ELSE HeaderTall + FooterTall
Fits(w) == CardTall + BoxTall <= PageTall(w)

VARIABLES win, shown, card, waited, age, hold, hubOpen, undone, focus, moved, letGo

vars == <<win, shown, card, waited, age, hold, hubOpen, undone, focus, moved, letGo>>

Others == hubOpen \ {shown}
Least(s) == CHOOSE a \in s : \A b \in s : a <= b

TypeOK ==
  /\ win \in Windows
  /\ shown \in Asks
  /\ card \in Cards
  /\ waited \in 0..ArmAfter
  /\ age \in 0..Keep
  /\ hold \in 0..HoldTicks
  /\ hubOpen \subseteq Asks
  /\ undone \subseteq Asks
  /\ focus \in Places
  /\ moved \in Places
  /\ letGo \in BOOLEAN

Init ==
  /\ win \in Windows
  /\ shown = 1
  /\ card = "presented"
  /\ waited = 0
  /\ age = 0
  /\ hold = 0
  /\ hubOpen = Asks
  /\ undone = {}
  /\ focus = "card"
  /\ moved = "card"
  /\ letGo = FALSE

Present(a) ==
  /\ shown' = a
  /\ card' = "presented"
  /\ waited' = 0
  /\ age' = 0
  /\ hold' = 0

Arm ==
  /\ card = "presented"
  /\ waited' = IF waited + 1 >= ArmAfter THEN ArmAfter ELSE waited + 1
  /\ card' = IF waited + 1 >= ArmAfter /\ Fits(win) THEN "armed" ELSE "presented"
  /\ UNCHANGED <<win, shown, age, hold, hubOpen, undone, focus, moved, letGo>>

ReceiptTick ==
  /\ card = "receipt"
  /\ LET a == IF age + 1 >= Keep THEN Keep ELSE age + 1
         h == IF hold > 0 THEN hold - 1 ELSE 0
     IN IF a = Keep /\ h = 0 /\ Others # {} /\ ~ReceiptStalls
          THEN /\ Present(Least(Others))
               /\ focus' = "card"
               /\ moved' = "card"
               /\ letGo' = FALSE
          ELSE /\ age' = a
               /\ hold' = h
               /\ UNCHANGED <<shown, card, waited, focus, moved, letGo>>
  /\ UNCHANGED <<win, hubOpen, undone>>

Answer ==
  /\ card = "armed"
  /\ shown \in hubOpen
  /\ card' = "receipt"
  /\ age' = 0
  /\ hold' = IF shown \in Rollback THEN HoldTicks ELSE 0
  /\ hubOpen' = hubOpen \ {shown}
  /\ undone' = undone \ {shown}
  /\ IF hubOpen \ {shown} = {}
       THEN /\ focus' = "list"
            /\ moved' = "list"
            /\ letGo' = TRUE
       ELSE UNCHANGED <<focus, moved, letGo>>
  /\ UNCHANGED <<win, shown, waited>>

Undo ==
  /\ card = "receipt"
  /\ shown \notin Rollback \/ hold > 0
  /\ hubOpen' = IF shown \in Rollback /\ ~UndoCardOnly THEN hubOpen \cup {shown} ELSE hubOpen
  /\ undone' = undone \cup {shown}
  /\ Present(shown)
  /\ UNCHANGED <<win, focus, moved, letGo>>

Select(a) ==
  /\ a \in hubOpen
  /\ Present(a)
  /\ focus' = "card"
  /\ moved' = "card"
  /\ letGo' = FALSE
  /\ UNCHANGED <<win, hubOpen, undone>>

Resize(w) ==
  /\ w # win
  /\ win' = w
  /\ IF card \in {"presented", "armed"}
       THEN /\ card' = "presented"
            /\ waited' = 0
       ELSE UNCHANGED <<card, waited>>
  /\ UNCHANGED <<shown, age, hold, hubOpen, undone, focus, moved, letGo>>

PutKeyboard(p) ==
  /\ focus' = p
  /\ moved' = p
  /\ letGo' = (p # "card")
  /\ UNCHANGED <<win, shown, card, waited, age, hold, hubOpen, undone>>

Frame ==
  /\ focus # "card"
  /\ ~letGo \/ CardReclaimsFocus
  /\ focus' = "card"
  /\ UNCHANGED <<win, shown, card, waited, age, hold, hubOpen, undone, moved, letGo>>

Next ==
  \/ Arm
  \/ ReceiptTick
  \/ Answer
  \/ Undo
  \/ \E a \in Asks : Select(a)
  \/ \E w \in Windows : Resize(w)
  \/ \E p \in Places : PutKeyboard(p)
  \/ Frame

Spec == Init /\ [][Next]_vars

CardAlwaysArmsOnCompactWindow == card = "presented" => waited < ArmAfter

NoFocusTugOfWar == focus = moved

UndoWiredAndFlowAdvances ==
  /\ \A a \in undone \cap Rollback : a \in hubOpen
  /\ (card = "receipt" /\ age = Keep /\ hold = 0) => Others = {}

====
