# The six cargo lines (+ #1425) at #2880's merge base 2d588ffee (c-2880, q2880 control, 2026-11-29)

Tree <tree>, checked out at 2d588ffee549bd782e8a271638d2069678293bbe (#2880's merge base). It differs from #2880's head 9c345d6ae only in crates/deep-app/src/rows.rs, tests/acceptance/2690 and evidence.
Base lines at the control's start: origin/main 84146ee888332d0492057193272a1bd1853f1e3e, merge-base 2d588ffee549bd782e8a271638d2069678293bbe.
Each line ran alone, once, on CPUs 12-15, 23:45:35-23:46:22Z, load ~27. The head readings come from q2880 part a (22:33-22:45Z, origin/main 0f0029f3a, merge base 2d588ffee).

| Line | Head 9c345d6ae | Base 2d588ffee | Assertion (identical at both) |
|---|---|---|---|
| deep-app card_unseen a_card_behind_a_lock_or_on_a_display_asleep_is_not_armed_until_shown_for_its_interval | FAIL | FAIL | card_unseen.rs:370: session_locked:true for 2,250 ms gives ["armed"x5], not ["presented"x4,"armed"] |
| deep-app card_unseen a_picture_drawn_behind_a_lock_was_not_shown | FAIL | FAIL | card_unseen.rs:418: left Some((0,1)), right Some((1,1)) |
| deep-app acceptance_34 ac11 | FAIL | FAIL | record_reader.rs:668 "BLOCKED: setup: the log should end at 898": left 900, right 898 |
| deep-show kinds::every_structured_field_prints_forms_that_take_its_own_values | FAIL | FAIL | kinds/tests.rs:64 "logic@1.settings: {name -> default number} doesn't read: default number is no type the form language names" |
| deep-show registries::the_paths_listing_is_what_the_full_set_seals | FAIL | FAIL | registries.rs:293 "packages/contracts/canvas-paths.json drifted from the seal" |
| deep-gpu-layer live::the_check_refuses_the_full_screen_every_pass_scene_naming_what_the_device_held | FAIL | FAIL | live.rs:3106 "the check names 623232072 bytes, the device held 557318144" |
| tests/acceptance/1425/imports.test.ts "each one's panel tree is byte-equal to the merge base's" | FAIL | FAIL | claude-code and codex: "the host exited 2 after 0 trees"; "main.js:1 uses `quotes`, which is not on the panel catalog" |

Reading: every line fails at the base with the same assertion, so each is the base's (main's), not #2880's. Each is listed in #2880's body with its assertion: not proven, not fixed there, and no new issue filed.
