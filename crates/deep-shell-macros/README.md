# deep-shell-macros

## What it is for

The shell's one attribute macro (#4382): `#[deep_shell::ui::test]` on a function that takes `cx: &mut TestAppContext` makes it a test that runs with a fresh `TestAppContext::single()`, as GPUI's `#[gpui::test]` did. deep-shell re-exports it beside its `test` module.

## Where new code goes

`src/lib.rs`.

## What it may import

The compiler's `proc_macro` only.

## Deviations

None.
