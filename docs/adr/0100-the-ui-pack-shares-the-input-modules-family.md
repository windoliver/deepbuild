# 0100: the ui pack shares the input module's family

Status: accepted (#1471). The design states the outcome under Packs (`docs/canvas-primitives.md`): `ui.radial@1` is a pack widget over a `choice` and a `point`. The decisions below are the ones written nowhere else.

## A pack's name beside a module's kinds

- **A pack may be named for a kind family a canvas module registers.** #3990 put the input module's `ui.scroll@1` in the `ui` family, and the pack check then refused every pack named `ui`, the issue's own `ui.radial@1` among them.
- **It is refused only where it would capture a module's kind.** A pack named for a module, or one whose recipe or kind is a kind the module registers in that family (`ui.scroll`), is refused at `name` as before. A document's `ui.scroll@1` therefore still resolves to the module, and `ui.radial@1` to the pack.

## A choice's keys

- **A `choice` control's `keys` write an entry on the key's press and none on its release.** Before, only a `press` control's keys were routed, so a choice had no keyboard path though the design gives every control one. A press control still writes both halves.
- **No document on main carried a choice with `keys`**, so no track, hash or golden moves.

## The wheel's program

- **The option count rides the pointer's cell.** A logic item reads entries only, never an input's value, and the pick rule depends on how many places are filled. The point control's grid sits 65,536 px × the count to the left of the centre, so a cell's x is dx + 65,536 × n. A view is under 32,768 px, so dx and n come apart exactly.
- **A digit past the wheel's options writes −2**, which the program reads as no pick. Escape writes −1, which closes the wheel.
- **Nearest by bearing is the whole pick rule.** A place within 22.5° is always nearest. Between 22.5° and 45° it loses to the adjacent eighth place exactly when that place is filled.
- **The highlight is drawn from the program's arrays.** `on0` to `on7` are scalars a driver reads, one per option, since a driver reads no element of a longer array.
- **The centre does not clamp into the view.** A recipe reads the frame (`fw`, `fh`) and not its instance's place, so the clamp needs a core addition the issue's criteria don't ask for.
