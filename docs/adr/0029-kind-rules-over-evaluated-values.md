# 0029: Kind rules over evaluated values

Status: accepted (#2221). The design (canvas primitives: Pack: kind rules and the kind kit) lets a pack kind's rule read
"its params, its outputs and its derived items' evaluated values", and gives params a soft range (Item and kind). It
names no form for a derived item's field in an expression, no shape for a recipe's `outputs.values`, and no code for
the soft-range warning. The decisions below are the ones written nowhere else.

## What a rule's `expr` names

A pack kind's rule (`kinds.<kind>.rules`) reads three kinds of name, all parsed by the closed function list as it
stands, with no new syntax:

- **`<input>`**: the instance's param, as before (#202).
- **`<value>`**: a name of its recipe's `outputs.values`. `outputs.values` is `{name → expression}`, each in the
  language of the recipe's `let` and read after it, over the instance's inputs and the recipe's lets. A value named as
  one of the recipe's inputs or lets is refused at the pack check with `out_of_range` at
  `recipes/<recipe>/outputs/values/<name>`.
- **`<step>.<field>`**: the param `field` of each derived item the recipe's step `<step>` writes, as expanded:
  `<instance>.<step>`, or each `<instance>.<step>.<index>` of a repeated step. This is the closed function list's dotted
  name (#540, as `aim.ray.dir` reads a control's entry): a dot followed by a name that is no swizzle is one variable
  named by its path. The rule is read once per derived item of the step, beside the instance's inputs and values, and
  holds only where it holds for each. A rule may name several steps' fields, at most one of them a repeated step, so it
  is read once per derived item of that step, beside the single derived item of each other step.

A rule that names a step the recipe lacks, two repeated steps, or a field whose name is a swizzle (one to four of `x y z w`, or of
`r g b a`, such as `w` or `bar`), is refused at the pack check with `out_of_range` at `kinds/<kind>/rules/<i>/expr`,
naming the name. A step that writes no derived item for an instance, such as one whose `when` reads false, leaves
the rule unread there: it raises `not_run`, never a pass. A swizzle-named field can't be read this way, since the closed function list reads `leg.w` as a
swizzle of `leg`. A recipe's own `rules` (#490) still read only its inputs, since their inline twins are checked from
params alone, with no expansion.

## What a failing rule names

A rule broken by a derived item's field raises `kind_rule` as before, with `ids` of the derived item first and then the
instance, its path `items/<derived item>/params/<field>` (the first field the rule reads, in the order of its text, of
the repeated step whose item broke it when it names one),
and `actual.item` the derived item's ID beside `actual.rule`, `actual.expr` and `actual.pack`. A rule broken with no
derived item names the instance, at `items/<instance>/params`, as before.

## Rules at times on a moving param

A rule `at: [time]` on an instance whose param a channel or a driver targets (`items/<instance>/params/<input>`)
reads that param's evaluated value at each of its times, in the order written, from the canvas module that evaluates
the document at a time (the motion module registers that reading, as it registers a cue list's times for #142). Its
outputs are evaluated again from those values. The first time it fails is the issue's `actual.t`, in flicks, and the
rule is not read at later times. A build with no module that reads a param at a time, or a document that module
refuses, raises `not_run` as before, and so does a rule at times that reads a derived item's field of a moving
instance: derived items are expanded once, at check, from the inputs as written, never per frame. So does a rule at times
that reads a derived item's field when a channel or driver, the document's or the recipe's, moves any derived item of
the instance, and every rule at times on a nested instance whose parent instance moves. A sweep over any of these stays
`sweep_unbounded`. The motion module reads the document with its lowered items, so a param left out reads its
default.

## The kind kit

A derived item a patch broke out is read as the writer's item of that ID. A clean example on which a rule raises
`not_run` or `sweep_unbounded` fails the kit's rules part, as a clean example that breaks a rule does: a rule left
unread is never a pass.

## Soft ranges

A recipe input of type `number` or `integer` takes `soft_min` and `soft_max`, numbers within its `min` and `max`
with `soft_min` at most `soft_max` (else `out_of_range` at the pack check, at
`recipes/<recipe>/inputs/<input>/soft_min` or `soft_max`). An instance
whose param lies inside the hard range and outside the soft range raises a warning, code `soft_range`, naming the
instance, at path `items/<instance>/params/<input>`, with `actual` the value; the document still checks. A value
outside the hard range raises `out_of_range` only, never `soft_range` beside it. A param left out takes its default,
which the pack check holds inside the hard range and may hold outside the soft one.
