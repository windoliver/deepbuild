---
name: deepbuild
description: DeepBuild's tools for an agent session. Use them to ask the person, record what is open, claim your task done and run the checks that decide it. Generated from DeepBuild 0.0.0's Building blocks table; never edit by hand.
version: 0.0.0
---

# DeepBuild

Your word is never evidence; only check results are. Nothing missing or unrun passes. You can't change checks or decisions, and no tool answers, decides or overrules. This skill says when to use each block and what it never does; each tool's schema says what it takes.

Begin each task with deep_status, which shows where your session stands; read it once, since deep_run's answer is the run's outcome and no verdict appears until the checks are judged. Predict before you run: declare your claim with what you expect each check to show, then run the checks. Make each call once, never again with the same input. When the hub is unreachable, nothing was recorded; call again once it is back.

## Event

- deep_search. Search your wiki, past decisions and the project's spec, and in your own session its open items and verdicts, read only; every hit names its source.

Never: Written under another writer's name, changed or deleted.

## Claim

- deep_claim. Declare your task done at a commit, with what you expect each check to show before it runs; the checks then decide.

Never: Given a verdict by its own agent.

## Check

- deep_status. Read where your session stands: the hub's gates; what each of your open tasks has left to prove; the checks the repo's spec names; your open asks, each with its state, its default and its deadline; your open items; and each of your claims with its runs, its verdict and any run that contradicts what you predicted.
- deep_propose. Propose a change you may not make yourself, such as to a wiki page, a rule, a check or a spec, with what it rests on; it waits in the person's inbox for them to make, so go on with the rest meanwhile.
- deep_run. Run a check the repo's spec names, for your claim at its commit; it answers with the run's outcome and its evidence once the run finishes.

Never: Edited once protected, or the only cover for a claim when that claim's agent wrote it.

## Verdict

- deep_status, as under Check.

Never: Written by an agent or an extension, or a PASS resting on a model's judgment alone: each assertion names its oracle, code, model or person.

## Ask

- deep_status, as under Check.
- deep_ask. Ask the person what only they can answer, a taste call or a choice, or raise a task only a person can do, naming the check that will prove it done. It waits for the answer and returns it, or says it is still waiting, with the ask's deadline and default.
- deep_wait. Keep waiting on an ask you raised, once deep_ask says it is still waiting.
- deep_root_plan. Propose a root plan for a host, with the script you wrote there, locked by its hash, and each step with its undo or null when it has none. The person reads it, says yes or no, and runs it themselves with deep host run in their own terminal, where sudo asks for their password.

Never: Answered by an agent, or by an extension except by naming a decision, rule, budget or request of yours that the core checks.

## Decision and standing rule

- deep_propose, as under Check.

Never: Applied or widened by an agent.

## Evidence and open item

- deep_status, as under Check.
- deep_open_item. Record what is still open on your task, such as a kind or a field a piece needs that does not exist, instead of working around it.
- deep_evidence. Attach a file from your working folder as evidence, stored by its hash.

Never: An open item closed by its own agent without evidence.

## Spec

- deep_propose, as under Check.

Never: In force before you approve it.

## Task definition of done

- deep_status, as under Check.
- deep_propose, as under Check.

Never: Drafted from the working session's work, or changed by it.

## Environment and lease

- deep_env. Bring your worktree's own stack up, on ports leased to that worktree, ready only once its health route answers, or take it down; every process runs through the supervisor.

Never: A process stopped that DeepBuild can't prove it started.

## Screen and panel

- deep_propose, as under Check.
- deep_show. Draw a canvas document, a figure, a map, a chart or a sheet, on your own claim, ask or prompt, in your own layer; it answers presented, refused or not presented, with the document's issues and snapshots by hash.
- deep_drive. Drive a replica, a headless copy of the app on a fixture or on a read-only copy of your record. Launch it, act on what you locate by role and name, label or text, open a page by its address, wait for it to settle, see it as text snapshots, screenshots and recordings, and close it to free it. At most two run on a machine, under a lease.

Never: Drawn over the question card, run past its grant, painted in the status colors except through a status binding, pushed to you, or taken as proof.

## Index

- deep_search, as under Event.

Never: The source of truth; the wiki's pages are.

## Source and reading

- deep_search, as under Event.

Never: Called from a panel or past its quota, or a reading without its source and as-of time, or a tool not counted as read.

## Job (R6, with the agent tools for scenes)

- deep_job. List the job kinds and the tools that qualified for each, and run a kind on one tool pinned by name@version, outside the hub's process; a rerun with the same tool, params and input bytes is a cache hit that starts no process.

Never: Run in the canvas core or a frame, change a document, count as a verdict, or hand an item an output before the kind's output checks pass.

## Canvas

- deep_kinds. Look up what this core can draw before you write a document, with the kinds, recipes, packs and registries it has, each with its schema, an example by hash, its stability and whether it is available here; the word another tool uses for one, from a familiar-names pack; and the installed guides and gallery, read in pages.
- deep_query. Read a revision of a document as evaluated data by stable ID instead of as a picture: its rows and the values at items/<id>/<field> at the times you name, each answer with a coverage block that names what it cut; its summary, with counts by kind, writer layer and canvas module; the why behind one value, naming the canvas module, operator and document paths that made it; every row that names an item, a table row, a pack entry or an asset, before you remove or rename it; what costs most, its items and assets ranked by the meter's own terms; or one frame of a pixel asset as rows of palette keys, the same rows sprite.rows writes, with its color counts and, against another frame, the pixels that changed. It reads only what your session may read.

Never: Drawn outside its panel or over the question card.

## Physics

- deep_show, as under Screen and panel.

Never: Code run per step, a body created mid-run, a GPU simulation's result used in a check, or a claim passed by a clip.

## Media

- deep_show, as under Screen and panel.

Never: Sound that starts without your gesture, a capture without the system picker or the OS permission, or without its indicator, a microphone combined with network access you didn't see, or a voice cloned from evidence.

## Working on a canvas document

Start from a piece recipe, or from a kind deep_kinds lists. Check the document with deep_show before you render it. Then render small and read its issues. Fix by patch, changing one item at a time, and render in full only once the numbers pass; judge by numbers, never by eye. When no kind or field does what the piece needs, raise an open item with deep_open_item naming the missing kind or field, instead of approximating it. When a logic step needs more fuel than its step ceiling, which deep_kinds lists by step rate, budget class and host, split the work across steps and keep the progress in memory. For a formula, run the typeset job with deep_job: it turns LaTeX or Typst into an SVG with one id per term, which a vector@1 item imports, so a step moves the terms two formulas share; never set a formula as text.

A film's brief names the craft checks it wants, which hold it to the brief's thresholds and never pass it on their own; before its first render, read each one's description, thresholds and fix in the guide `craft` with deep_kinds.
