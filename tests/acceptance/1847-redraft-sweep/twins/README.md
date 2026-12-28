# #1847 wrong programs (blind sweep)

Two twins, each the change's `crates/deep-app/src/panel_module.rs` with the lines its `lines.json` names replaced.
Neither was built or run by the job that wrote them.

- `reads-only-plain-strings`, for `#1847.675d2963`: in `check`, the arm for an import whose module name is not one
  plain string (`Err(Unread::Spelled)`, five lines that return the refusal) becomes
  `Err(Unread::Spelled) => continue,`. The check then passes over a template literal, a computed `import(...)` name and
  a computed `require(...)` name, as the issue says the merge base did, at pack check and at load. Expected: the first
  test fails at its exit-status `expect`, naming each of the three panels as not refused.
- `refuses-own-scripts`, for `#1847.fc64718b`: in `check`, the test that refuses a specifier that is neither
  `@deepbuild/panel` nor a plainly named script of the panel's own loses its `!`
  (`if specifier != MODULE && (plain_name && script(specifier)) {`), so a panel's own `./words.js`, named by a plain
  string, is refused. Expected: the second test fails at its exit-status `expect`, naming the panel `plain` as refused
  at pack check and not loading. It also refuses `computed-import`'s plain import of `./parts/loader.js` at `main.js:2`,
  so the first test fails on it too.
