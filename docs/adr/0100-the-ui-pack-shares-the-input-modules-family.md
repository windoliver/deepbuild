# 0100: the ui pack shares the input module's family

Status: accepted (#1471). The design states the outcome under Packs (`docs/canvas-primitives.md`): `ui.radial@1` is a pack widget over a `choice` and a `point`. The decisions below are the ones written nowhere else.

## A pack's name beside a module's kinds

- **The old rule refused a pack named for any kind family a canvas module registers.** It came with the pack format (#306) and no criterion, acceptance test or design line states it. #3990 put the input module's `ui.scroll@1`, `ui.tree@1` and `ui.tabs@1` in the `ui` family, and the rule then refused every pack named `ui`: this issue's own `ui.radial@1`, and the `ui` pack #413's acceptance tests install.
- **The new rule refuses a pack only where it would capture a module's kind.** A pack named for a module, or one whose recipe or kind is a kind the module registers in that family (`ui.scroll`), is refused at `name` as before. A document's `ui.scroll@1` therefore still resolves to the module, and `ui.radial@1` to the pack.
- **A module that later takes a kind a pack already names wins.** A build admits each pack once per version against its own registry, so that build refuses the pack at `name` with the same message, and the pack's other kinds go with it. The message doesn't say which kind collided, and a document that names the refused pack reads as it does for any refused pack today. Both are open points.

## A choice's keys

- **A `choice` control's `keys` write an entry on the key's press and none on its release.** Before, only a `press` control's keys were routed, so a choice had no keyboard path though the design gives every control one. A press control still writes both halves.
- **No document on main carried a choice with `keys`**, so no track, hash or golden moves.

## The wheel's program

- **The recipe owns the wheel's layout and hands it to the program in the pointer's cell.** A logic item reads entries only, never an input's value, and the pick rule needs each eighth's option, how many options there are and the dead zone. The point control's grid sits to the upper left of the centre by 8,192 px × a code on each axis, so a cell is the pointer's offset plus 8,192 × the code. x carries the options at N, NE, E, SE, S and SW, 3 bits each; y carries those at W and NW, the count in 4 bits and the dead zone in px above them. A cell is 32 bits, so the pointer must stay within 4,096 px of the centre.
- **The program holds no layout.** It picks among the eighths whose option is under the count, so each of the four planted twins is a wrong line of the recipe.
- **A digit past the wheel's options writes −2**, which the program reads as no pick. Escape writes −1, which closes the wheel.
- **Nearest by bearing is the whole pick rule.** A place within 22.5° is always nearest. Between 22.5° and 45° it loses to the adjacent eighth place exactly when that place is filled.
- **The highlight is drawn from the program's arrays.** `on0` to `on7` are scalars a driver reads, one per option, since a driver reads no element of a longer array.
- **The centre clamps by two inputs.** A recipe reads its inputs and the page's size, never where its instance stands, so a wheel placed by the item's `at` cannot move itself. With `fit: true` the wheel stands at `centre`, moved in until its 108 px disc is on the page, and the item carries no `at`. The page is the document's `size`; under a camera that shows less than the page, the wheel can still leave the view.
