// The playtest's codes in the check catalog, under the plug-in (Check input: playtest), each with its meaning and fix.
// playtest.not_live's subject and planted twin are #1046's; it is catalogued here so the kind's codes are whole.
// The bands, expectations and the play interface's codes are #555's; the soak's, rules.legal's and logic.edges' #1048's;
// grid.reach's #556's, with grid.same #3265's and grid.skipped #3263's.

export const CODES = {
  'playtest.not_live': {
    meaning: 'The subject is a tour-only fallback, a video or a still, not the piece played live.',
    fix: 'Give the playtest the piece\'s document, or an export whose web player plays the document it holds.',
  },
  'playtest.stuck': {
    meaning: 'A run\'s measure moved less than its rule\'s amount for its rule\'s time before the run reached every goal.',
    fix: 'Open the frame at the step it was found stuck and the step it last moved, and let the player move on from there.',
  },
  'playtest.goal_missed': {
    meaning: 'No run reached a goal, or a run missed a goal that says each.',
    fix: 'Make the goal reachable from the start, by the route the bots take.',
  },
  'playtest.trap': {
    meaning: 'The piece\'s logic trapped in a run, as logic.trap reports it.',
    fix: 'Fix the item\'s step at the step named, with the entries that step read.',
  },
  'playtest.over_budget': {
    meaning: 'A step\'s logic fuel, the piece\'s own, passed the step ceiling for its budget class, or the jumper played more throwaway copies for a link than its budget.',
    fix: 'Do less work a step, or spread it over steps, so the busiest step stays within its ceiling.',
  },
  'playtest.replay': {
    meaning: 'A run\'s recorded track, played again without its bot, didn\'t reach the same full-state hash.',
    fix: 'Make every input the run read an entry on its track: nothing the piece reads may come from outside it.',
  },
  'playtest.band': {
    meaning: 'The interval of the share of a bot\'s runs that reached a goal, read at 1.96, lies wholly outside the band the brief gives it.',
    fix: 'Open the runs that missed (or reached) the goal against the band and change what decides it in the piece.',
  },
  'playtest.expect': {
    meaning: 'A run of a bot that must miss a goal reached it.',
    fix: 'Open the run at the step named: the game must not hand that goal to a player who plays that way.',
  },
  'playtest.always': {
    meaning: 'A rule the brief says holds at every step was false at a step of a run.',
    fix: 'Open the run at the step named, with the values named, and keep the rule true there.',
  },
  'playtest.order': {
    meaning: 'In a run, what an order rule puts second was true at a step before what it puts first had ever been.',
    fix: 'Open the run at the step named, and let the second happen only once the first has.',
  },
  'play.missing': {
    meaning: 'The piece publishes no array, or one of the wrong type, for a name the play interface declares.',
    fix: 'Publish the named array as the interface locked in the brief declares it; the interface itself doesn\'t change.',
  },
  'play.self': {
    meaning: 'At a step of a run, the array the play interface names as units.self held a value that names no unit, or a unit whose alive is 0.',
    fix: 'At the step named, have the piece name a living unit: move self on in the step its unit dies, and keep it within the units.',
  },
  'play.out_of_range': {
    meaning: 'A published value of a name the play interface gives a range lay outside it, or a link named a cell off the grid.',
    fix: 'Keep the named value within its range at the step named, in the row named, and each link within the grid\'s cells.',
  },
  'playtest.fell': {
    meaning: 'A roamer\'s unit went below the brief\'s kill_y or outside its bounds, by moves through the interface\'s controls.',
    fix: 'Play the finding\'s track to the step named and close the hole, ledge or wall gap the unit left the level through.',
  },
  'playtest.trapped': {
    meaning: 'No roamer round from a cell reached another cell in trap_rounds rounds, and the requirement lists trapped.',
    fix: 'Play the finding\'s track to the cell named and give the player a way out of it.',
  },
  'playtest.unreached': {
    meaning: 'Navigation-graph nodes inside the bounds lay in no cell the roamer archived in its budget, and the requirement lists unreached.',
    fix: 'Connect the nodes named to the start, or take them out of the level the graph is baked from.',
  },
  'playtest.soak': {
    meaning: 'In a soak\'s long run, a window\'s logic memory, save size or p99 step time passed the brief\'s limit.',
    fix: 'Open the window named: free what the piece keeps growing, or keep a step\'s work and a save within the limits.',
  },
  'race.on_course': {
    meaning: 'In a run of a piece that races, a car\'s chassis centre was further from the declared line than half the course\'s width less half the car\'s.',
    fix: 'Open the run at the step named and slow the car for the bend, narrow its lane or widen the course there.',
  },
  'race.ram': {
    meaning: 'In a run of a piece that races, a car hit one ahead of it that was moving under 1 m/s.',
    fix: 'Open the run at the step named: have the car pass or wait behind the one ahead, and give it the room its brakes need.',
  },
  'race.field': {
    meaning: 'The interval of the share of a bot\'s runs whose field came home with its spread, the seconds from the first car home to the last, inside the brief\'s band lies wholly outside the share it asks for.',
    fix: 'Read the spreads the failure lists: spread the cars\' skills to widen the field, or bring them together to narrow it.',
  },
  'rules.listed_refused': {
    meaning: 'A row the piece listed, put as its entry from a state a run reached, wasn\'t taken: accepted didn\'t rise, refused did, or nothing else changed.',
    fix: 'List only what the piece takes from that state, or take what it lists, at the run and step named.',
  },
  'rules.unlisted_taken': {
    meaning: 'An entry no listed row held, put from a state a run reached, was taken or changed a declared name instead of raising refused.',
    fix: 'Turn down every entry the piece doesn\'t list, at the run and step named, raising refused and changing nothing else.',
  },
  'logic.trap': {
    meaning: 'A control put at one of its kind\'s edge values, from a state a run reached, trapped the piece\'s logic.',
    fix: 'Play the track named and handle that value in the function and offset named, such as a zero divisor or an empty text.',
  },
  'logic.non_finite': {
    meaning: 'A control put at one of its kind\'s edge values wrote a NaN or an infinity to a declared array.',
    fix: 'Play the track named and keep the array named finite for that value.',
  },
  'grid.unreached': {
    meaning: 'On a floor a run generated, a goal or a cell of a class the brief lists can\'t be reached from the start, through doors and through locks whose keys are reached first.',
    fix: 'Open the floor of the run, seed and depth named, and join the cell named to the reached cell nearest it, or move a lock\'s key in front of it.',
  },
  'grid.skipped': {
    meaning: 'On a floor a run generated, a goal is still reached with every cell its need names closed: a route goes round the key, the bridge or the room the brief says the goal needs.',
    fix: 'Open the floor of the run, seed and depth named, and close the route named where it leaves the way the need names, so the goal is reached only through it.',
  },
  'grid.same': {
    meaning: 'Fewer of the floors the runs generated at a depth were distinct by hash than the share the brief gives differ: the generator repeats its floors from run to run.',
    fix: 'Generate every floor of the depth named from the run\'s own seed, so that runs of other seeds play other floors.',
  },
  'grid.flow': {
    meaning: 'A flow field, once its lag after the grid changed was over, led a cell up in cost, into a solid cell or round a loop, or left a spawn short of every target.',
    fix: 'Refresh the field within the lag after the grid changes, so each cell steps to an open neighbour of lower cost, at the run, step and cell named.',
  },
  // #851: a game shell's journeys (Check input: shell journeys).
  'shell.reads': {
    meaning: 'A level of a game shell reads or mirrors an array its own document doesn\'t hold, such as another level\'s.',
    fix: 'Read only the level\'s own arrays, and what an earlier level hands on through its carry record at step 0.',
  },
  'shell.screen': {
    meaning: 'At check, the document holds no shell, or the shell names a screen, a level or a document it lacks, past 16 screens or outside 1 to 64 levels, or a screen\'s back or a control\'s go names a screen it lacks.',
    fix: 'Give the shell each screen and level it names with its document, and send back and go only to screens the shell holds.',
  },
  'shell.control': {
    meaning: 'At check, a shell screen\'s control is of a kind a shell doesn\'t take, names an item its document lacks or does nothing a shell control can, or the screen lists too many controls, a focus order naming another, or a prompt its document lacks.',
    fix: 'Draw each control named by an item of its own screen\'s document, give it one thing a shell control does, and keep focus and prompts to the screen\'s own controls and items.',
  },
  'shell.setting': {
    meaning: 'At check, a custom setting of the shell isn\'t a choice, slider or toggle with numbers and a default inside its options or range, or a control sets a custom setting the shell doesn\'t declare.',
    fix: 'Declare the setting named under settings.custom with numeric options or a range and a default inside them, before a control sets it.',
  },
  'shell.done': {
    meaning: 'A level of a game shell was marked done where its own done never turned true, or its mark was cleared by anything but start fresh or delete.',
    fix: 'Mark a level done only at the step its done turns true, and clear marks only through start fresh or delete.',
  },
  'shell.profile': {
    meaning: 'Start fresh showed a level marked done, or a relaunch showed a level\'s mark other than the launch before it left it.',
    fix: 'Keep the marks in the shell\'s profile record, read it at launch, and empty it on start fresh.',
  },
  'shell.daily': {
    meaning: 'The shell\'s daily names a level it lacks or a score path that level doesn\'t hold; or a daily run started on another day than its clock reading\'s in UTC, or changed the kept days, the streak or the best streak other than by its day\'s first finished run.',
    fix: 'Name one of the shell\'s levels and an array that level\'s logic writes; take the day from the clock reading in UTC, and keep only a new day\'s first finished run.',
  },
  'shell.replay': {
    meaning: 'A level\'s track, replayed with no shell, couldn\'t be played, or differed from the run in a value it reads at a step or in its final full-state hash; or, in the replay journey, a level stepped while its replay showed, a press that skips a replay didn\'t end it, or the level\'s track or a step\'s full-state hash differed from a run with no replays.',
    fix: 'Give a level its settings only as entries on its own track, so the level replays alone as it played under the shell, and draw a replay from the level\'s bake while the level holds.',
  },
  'shell.unlock': {
    meaning: 'A level of a game shell was open before its turn: at the start beyond level 1, or past the next one when a level was completed.',
    fix: 'Open only level 1 at the start, and each next level when the one before it is completed.',
  },
  'shell.carry': {
    meaning: 'A level entered after the one before it was completed didn\'t start from that level\'s carry record.',
    fix: 'Give the earlier level\'s logic a carry and the later one a carry_in that accepts its layout, with the arrays named.',
  },
  'shell.pause': {
    meaning: 'A level paused and resumed reached a different full-state hash than a run never paused.',
    fix: 'Hold the level\'s clock and input while paused, so it continues from the step it was paused at.',
  },
  'shell.credits': {
    meaning: 'The credits screen\'s roll never reached its end, or back never left it.',
    fix: 'Give the credits screen its end step and a way back.',
  },
  'shell.device': {
    meaning: 'A journey couldn\'t be finished with one device alone, or its runs with keys, a pad and touches ended on different full-state hashes.',
    fix: 'Make the control named work from that device: keys and a pad move focus and adjust, touches tap; nothing may need a pointer drag alone.',
  },
  'shell.back': {
    meaning: 'From a screen, back pressed again and again didn\'t reach the title within 3 presses, or from a level it left without showing pause.',
    fix: 'Give the screen named a way back to the screen that opened it, and send back in a level to pause first.',
  },
  'shell.focus': {
    meaning: 'After a key or pad input on a screen, focus wasn\'t on exactly one enabled control at a step, was on a control under the top modal layer, or wasn\'t handed back to the control that opened a layer when back closed it.',
    fix: 'Hand focus to the next enabled control the step the focused one is disabled, keep it among the top modal layer\'s own controls, and give it back to the opener when the layer closes.',
  },
  'prompt.agree': {
    meaning: 'A prompt on a shell screen didn\'t show the glyph of the device that wrote the last entry by the next step.',
    fix: 'Draw the prompt named from the device that wrote last, never from one device\'s labels.',
  },
  'ui.layout': {
    meaning: 'On a shell screen at a size, two controls overlap past 1 px, a control\'s text runs outside it, a control lies outside the frame or one is under 24 × 24 px; on a modal screen, a control\'s text is under 4.5:1 contrast on its fill.',
    fix: 'Move or size the items named on the screen named so each control fits the frame, keeps its text and leaves the others clear.',
  },
  'ui.modal_depth': {
    meaning: 'A shell control would open a ninth nested modal layer while eight are open.',
    fix: 'Close a layer before opening another from the control named, or open the screen it goes to as a screen, not a modal.',
  },
  'ui.focus_trap': {
    meaning: 'A modal shell screen has no control that can take focus and its back is none, so nothing leaves it.',
    fix: 'Give the screen named a control that can take focus, such as one that does back, or let back close it.',
  },
  'wired': {
    meaning: 'A control a shell screen lists as enabled changed neither the full-state hash nor the screen within its step budget once activated.',
    fix: 'Bind the control named to what it says it does, or disable it.',
  },
  'side.feel': {
    meaning: 'A side controller\'s time to run speed, time to stop, coyote window or jump buffer, read in steps from probes of the piece, is more than a step from the locked feel\'s, or one press gave two jumps.',
    fix: 'Open the probe at the step named: step the x speed by the feel\'s rates, count each window as round(seconds × rate) steps, and spend the press and the window when a jump fires.',
  },
  'controls.inert': {
    meaning: 'Held at full range for the brief\'s hold, a declared action moved, turned, raised or climbed the self unit less than 10% of what the locked brief says, net of a run with no input.',
    fix: 'Bind the action named to what the brief says it does: read its control\'s entry where the unit moves.',
  },
  'controls.axis': {
    meaning: 'A move\'s displacement, net of a run with no input and in the unit\'s own frame at the run\'s start, lies outside the brief\'s cone of the expected direction.',
    fix: 'Map the stick\'s x to the unit\'s right and its y along its heading (x on the side form), not swapped and not in world axes.',
  },
  'controls.sign': {
    meaning: 'A declared action turns or moves the self unit against the sign the locked brief gives its direction.',
    fix: 'Flip the sign the piece reads the action\'s axis with, so +1 turns and moves the way the brief says.',
  },
  'controls.rate': {
    meaning: 'A declared action\'s speed, turn rate, jump height or climb speed, net of a run with no input, lies outside the locked brief\'s tolerance or below its least height.',
    fix: 'Scale what the piece does with the action to the brief\'s figure, and keep a stick\'s outer edge at full tilt.',
  },
  'access.rebind': {
    meaning: 'An action of a control can\'t be rebound: its control\'s bindings is none, or no settings row writes bindings.<action>.',
    fix: 'Give the control a bindings slot and the shell\'s settings screen a row that sets bindings.<action> for the action named.',
  },
  'access.hold': {
    meaning: 'A held action (release: true) has no toggle: its control names no toggle slot, or no settings row writes toggle.<action>.',
    fix: 'Give the control a toggle slot and the shell\'s settings screen a row that sets toggle.<action> for the action named.',
  },
  'access.caption': {
    meaning: 'A meaningful occurrence plays its spawn\'s sound with no caption, or with one shown for less than the caption profile\'s min_dur.',
    fix: 'Give the spawn named a caption whose dur is at least the profile\'s min_dur.',
  },
  'access.text': {
    meaning: 'A HUD text doesn\'t fit its box at a text size the shell offers.',
    fix: 'Widen or heighten the item\'s box, or shorten its text, so it fits at the largest text size named.',
  },
  'access.color': {
    meaning: 'Two sides are under the look\'s data distance in a color view; two classes are under 0.15 apart in a view; a danger class differs only by hue; an item projects under 12 px at 1080p; or a rarity tier doesn\'t rise in chroma or lightness.',
    fix: 'Change the look role named so the pair stays apart in every view, give the danger class a lightness step or a shape, enlarge the item, or brighten the tier named.',
  },
  'access.motion': {
    meaning: 'With reduced motion on, an item still flashes more than three times in a second, or a non-essential shake still moves the camera.',
    fix: 'Read settings.reduced_motion in the logic that drives the item named and leave it still while it is set, or mark the shot essential.',
  },
} as const;
export type Code = keyof typeof CODES;
