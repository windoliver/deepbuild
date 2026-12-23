# 0147: A knock is found before the solve

Status: accepted (#5994).

A car that meets a person fast enough knocks them down: the character body goes, and its ragdoll takes its place. These are the choices that took, in `crates/deep-physics-rapier/src/knock.rs`, `character.rs` and `ragdoll.rs`.

- **The sweep comes before the backend's step, not after a hit.** A character body is kinematic, so a contact with it stops the car as a wall does. Reading the hit afterwards would mean undoing a step. The chassis is swept over the step it is about to take instead, and the ragdoll is already there when the backend solves, so its own contacts share the momentum and write the `hit` rows.
- **The ragdoll is placed at the start of the step and integrated in it.** A `start` on the track places the bodies in state k and first integrates them in step k + 1. A knock found in step k has no such free step: the chassis would pass through a body that isn't there yet. So the first state that holds the ragdoll is the knock's own, and `ragdolls.<id>.start` names it.
- **The speed is the one they close at.** It is read along the normal at the point where they would meet, and the character's own planned move is taken from it. A car that brushes past at 10 m/s doesn't knock, and one that a person walks into at 5 m/s closes faster than it drives.
- **The step of the knock is state, and is written only when there is one.** The ragdoll's bodies are in the backend's checkpoint already. What a seek would lose is that the character has fallen, so that is what joins its row. A world with no knock writes the bytes it wrote before, and its recorded hashes stand.
- **A body is knocked once.** Getting up is a task of its own. Until then an `activate` brings the character back standing, and a second car stops against it.
- **A skin that a body moves is posed from the body.** A ragdoll's skin was placed from the document alone, so one that a character carries started where it stood at t = 0. The body the output reads now gives its place, both when the ragdoll starts and when its bones are written for drawing.
- **A kinematic bone is refused.** It follows its clip whatever hits it, so a ragdoll with one can't share a car's momentum, and the car would stop dead against it.
