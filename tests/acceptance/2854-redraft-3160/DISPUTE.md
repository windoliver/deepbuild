# Dispute: #2854's AC5 test pins the facts at `adapter.facts@9`

`tests/acceptance/2854/ac5-facts.test.ts`, through `handshakeFactsFailures` in `tests/acceptance/2854/helpers.ts`,
fails any facts file whose `schema` is not exactly `adapter.facts@9`, and requires
`packages/contracts/schemas/adapter.facts@9.json` to exist.

#2854's issue says "The facts go up one version: `adapter.facts@9` is `@8` plus a section `mcpHandshake`". That
describes the step #2854 took, not a rule that the facts stay at `@9`. Each later issue that adds a facts field takes
a new version on the same line, as `@5` to `@9` each did.

#3160 (PR 4066) adds three fields to Claude Code's facts, so it takes `adapter.facts@12`: `@9` with those fields and
nothing removed. `@10` and `@11` are paseo's line, built from `@3`. Under `@12`, Claude Code's `mcpHandshake` section
and its entries are unchanged, but #2854's AC5 now fails on the schema name alone:
`adapters/claude-code.facts.json: its schema is "adapter.facts@12", not adapter.facts@9`.

What the criterion asks is unchanged: each agent's facts name, for every covered version, the revision its MCP client
opens `initialize` with, beside the recorded request. With the held list cut back to lack a named revision, the
conformance check fails, naming the agent and the revision.

The redraft should judge that without requiring one schema name. For example, it could accept `@9` or any later
`adapter.facts@N` whose published schema still holds `mcpHandshake` as `@9` defines it. It must still fail on a facts
file that lacks the section or an entry, and on a held list cut back as the criterion says.
