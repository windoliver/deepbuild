# 0159: A bike balances by steering alone

Status: accepted (#5986).

A vehicle body with `balance` runs on two wheels in line and stays up as a bike does. These are the choices that took, in `crates/deep-physics-rapier/src/vehicle/balance.rs`.

- **No torque, anywhere.** The rule only sets the front wheel's angle. What rolls the body is the ground's sideways push at its two contacts, so a wheel in the air, a slippery floor or a slow bike lose it balance without a special case.
- **A balanced body's grip acts at its contacts.** Other vehicles take their sideways grip near the height of their centre of mass, which keeps a car from tipping and would keep a bike from leaning. A body with `balance` takes it at the ground, sized to stop both contacts' slip over the step, within grip × load. Bodies without `balance` keep the old path and their bytes.
- **The rule plans how fast it may roll.** It asks for a roll rate in proportion to how far it is from its lean, and never one its grip couldn't stop again. A plain spring toward the wanted lean fell over when a player threw the stick from side to side near the limit.
- **It keeps some grip and some steering back.** It leans for at most 0.9 of the grip its lighter wheel has, and at most 0.6 of the turn `steer_max` gives at its speed. Without the first, a brake in a full lean slid the rear wheel out; without the second, a bike slowing in a tight turn had no steering left to come upright.
- **On tyres it steers for a push, not for a path.** A tyre pushes sideways only as it slips, so a wheel set to the angle of the path wanted pushes late, and a tyred bike fell over within a second of any turn. The rule works out the push the ground must give, takes off what the rear tyre gives already, and points the front wheel at the slip that gives the rest, from the tyre's own curve. Only the front tyre answers at once, so it plans to stop its roll with less: 0.25 of the room in place of 0.7, and 0.8 of the grip in place of 0.9. A tyre on one wheel alone is refused, since neither rule holds it up.
- **It reads how fast it turns.** The wheel's angle that gives a push depends on the turn the body is already making, so the rule reads its yaw rate beside its lean, roll rate, speed and the turn asked.
- **Its state is what it saw last.** The roll rate is worked out from the lean it saw a step ago, so the last lean and roll rate are in every checkpoint, and one without them steers another way.
- **The stand is a push, too.** A foot on the low side pushes up from the ground, up to the body's weight. A bike without one stays awake while a wheel touches, or it would sleep standing.
