# The implementer's test for #6110: "I did it" judges a held workspace task again

Not a blind suite: the implementing session wrote it, for the issue's Scope line that no criterion covers ("I did it"
judges its merge with the workspace's main again, ADR 0108's decisions for a workspace), as `../6061-did-it/` does for
a repo. It reuses the blind world `../6110-redraft-1812/world.ts` unchanged.

`did-it.test.ts` runs the blind world: a workspace work run whose task's merge reads BLOCKED because the hub's code
root has no `deep-js-list`. It finds the run's unblock ask naming `cargo build -p deep-js-list`, links this checkout's
built `deep-js-list` into the code root, answers the ask `done` with `deep inbox answer`, and waits up to 20 minutes for
the task's newest `work.state` to read `PASS`, with one attempt on the task.

It needs `target/debug/deep-js-list` built in this checkout besides what `../6110-redraft-1812/` needs.
