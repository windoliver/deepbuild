# Warming a bay pair before a landing

A proof on a cold pair builds everything first and can run past its bound; it then leaves the pair cold for the next one, since a pair is sealed only when its holder closes it. This makes a warm-up run for the pair.

    ~/.local/bin/node ~/runs/kit/warm-bays/warm.mjs <new run name> <issue> <branch on GitHub> "<session>" >> /var/tmp/prq/queue.txt
    ~/.local/bin/node ~/runs/kit/v6b/kit.mjs arm <new run name>

Name the branch that is to be proved next: the change bay gets its merge with main, the base bay main, as a landing's proof at the trial does. If the kit refuses the plan nothing is printed for the queue.

- **It proves nothing, and a seal is not warmth.** A bay is sealed even when cargo fails or the step's bound stops it, so no build is lost, but a bay with little in it is then sealed too. Only a step that reads PASS has warmed its bay. A step that is killed outright (10 s after its bound) leaves its bay unsealed.
- **The pair can't be chosen.** A claim takes the lowest pair that is free. To warm pair 2, pair 1 has to be held by a live proof at that moment. The two steps claim one after the other, so check that both `BAY release` lines name one index: a lower pair that came free between them would leave two halves. `look.mjs` in `../before-ask` names the next pair of a landing plan when that pair is cold.
- **No proof may start while it is live.** Kit v6b counts a bay in use by anything but a proof as a leftover, so a proof that starts then reads INCONCLUSIVE, not run. A proof that runs already is not touched. So it goes only in the gap where a cold pair holds the line to one proof at a time.
- **What it builds:** the workspace's libraries and programs, not each test's binary, with the settings a proof builds with. `kit.mjs check` says "claims no bays", because the kit knows only a proof's claim: the ASK line says otherwise, on purpose.
- It has not run yet. Its first use is its test: read the two `BAY release` lines in its logs.
