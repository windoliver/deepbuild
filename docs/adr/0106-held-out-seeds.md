# 0106: held-out seeds

Decisions in `packages/checks/playtest`, `packages/extension-host/src/plays.ts`, `packages/hub/src/variants.ts`, `stop-judging.ts` and `core.ts`, from #5909.

- **The seed comes from the key held-out variants are sealed with.** #3229's key already rests where no session reads it. A subkey of its own (HKDF, `seeds`) keeps the two uses apart, and no second secret has to be kept. On a hub with no OS secret store the key lives in that process alone, so a restarted hub draws other seeds there, as a variant sealed by an earlier one no longer opens.
- **One seed a run, hashed to each run as the locked seed is.** The hub gives the check one number, and held-out run i plays hash(that number, i), so the host can tell the seeds a check may play from the number alone, and a check needs no new way to draw.
- **The seed is never written before it is played.** It is derived in memory as the run starts, from the run's commit and the definition's hash, which the run journal holds. The journal, `run.started` and the check's spec carry no seed, so nothing a session can read gives one away while the gate plays.
- **Every gate run draws, the merge base's too.** The check that fails on the base and passes on the change is then the same check. Only `deep_run` plays without held-out runs.
- **A playtest's result never carries.** A result shared by the files its run read would let a new commit pass on an older one's seeds, so a playtest lands on no shared key, as a timing check does.
- **Held-out runs take no further looks.** The locked runs double when a band is undecided. The held-out count is what the brief locks, so an undecided held-out band reads INCONCLUSIVE, and the person who wants a decision there raises `held_out`.
- **`held_out: 0` needs the brief to say it.** The plug-in compares the check's `play` with the brief's copy beside it, field by field, as `controls.agree` does, and refuses a 0 no brief gives.
