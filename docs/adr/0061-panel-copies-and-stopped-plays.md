# 0061: panel copies and stopped plays

Decisions in `crates/deep-app/src/installed.rs` and `crates/deep-relay/src/suite.rs`, from #2135.

- **The app keeps its copy of a view's panel under its package and its name.** `installed.rs`, `copy_of`. Two packages may each register a view of one name, so the name alone doesn't tell them apart. A package's ID is `<scope>/<name>`, and neither it nor a view's name holds a `+`, so the folder `<scope>+<name>+<view>` names one view.
- **A check a stopped play never ran doesn't pass.** `suite.rs`, where the play's result is read. A play that stopped at an error never ran the checks after it, so one of those with no failure recorded never passed; it reads INCONCLUSIVE.
