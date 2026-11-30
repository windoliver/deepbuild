# 0026: What the hub code moved for size said in comments

Status: accepted. The size ratchet's fix moves one named concept to a file of its own, and a new file starts with no comments ([0001](0001-code-carries-no-comments.md)). Each note below is what a comment on the moved code said, lightly reworded with its meaning kept.

## The core link (`packages/hub/src/core-link.ts`, from `server.ts`)

- **`CoreLink.started` resolves once the core is up.** That is once the record is open, the spool replayed, in-flight runs recovered and the extensions started, with the hook kinds they handle.
- **`OnFrame` is a frame from the core.** It carries its event's JSON text, or, with `caught` set, the head its subscriber's replay reached (#1575).
- **`coreInline` is the commit-on-event-loop plant.** It runs the core on the event loop, committing through the synchronous binding there.

## The root's config.json (`packages/hub/src/root-config.ts`, from `core.ts`)

- **`forgeAppIn` reads an app your settings name as `github.gate` or `github.agents` (#1325).** It gives its ID, and its key from the Keychain service named.
- **`stackSlotsIn` reads `stack.slot`.** It is how many warm stacks this machine keeps.
- **A config.json that isn't there yet, or doesn't parse, names nothing.** `configIn` answers undefined, so neither app is named and the slots are the default 4.
