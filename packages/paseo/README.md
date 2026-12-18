# @deepbuild/paseo

## What it is for

DeepBuild's paseo plugin (#55), loaded by paseo's daemon: every agent paseo opens gets DeepBuild's MCP server (`deep mcp`, launch-only, so nothing stays in paseo's saved configuration), and each turn's end and permission request goes to the hub as a hook request keyed by the agent's own session ID. A session deep-hook or the pi package bound first is only relayed. It sends the hub's send-back as the session's next prompt once the agent reads idle, and answers a permission request in paseo with the hub's decision. It never decides anything.

It is also the provider of DeepBuild's paseo channel (#1582), which brings Needs you to paseo's apps. When `~/.deepbuild/channels.json` names a `paseo` channel whose `api` is a loopback `http://127.0.0.1:<port>` origin, the plugin listens there for the hub's channel:

- `POST /needs-you` with `{item}`, the item as the hub rendered it, answered `{ack}`;
- `GET /needs-you/answers?after=<cursor>`, answered `{answers: [{thread_key, answer, account}], seen, cursor}`.

Paseo's apps show the items in a **Needs you** sidebar view. On 0.21.5 each app first asks whether to allow the plugin, and you pick the view under Settings, Sidebar, View. An app loads it only when the plugin's range holds the app's own version, whatever the daemon's. It goes through the plugin's RPC (plugin id `deepbuild`): the subscription `needs_you.items` sends `{items}` at once and on each change, and a thread sent to an app reads as seen; `needs_you.answer {thread_key, option, revision}` takes one answer per item revision, only for an item the hub made answerable, with one of its options, at the revision shown. Paseo signs no answer, so each carries the daemon's server ID (`$PASEO_HOME/server-id`) as its account: it counts only after you link that account on the trusted path (`channel.link`), and only for asks a verified channel may answer. Authority asks arrive view only.

## Where new code goes

- `index.server.ts`: the entry paseo loads on the daemon; nothing else.
- `index.client.tsx`: the entry paseo builds into its apps: the Needs you view.
- `server/plugin.ts`: the hooks, the order they reach the hub in, and placing words in a session.
- `server/hub.ts`: the hub's socket: one hook request per connection, one long wait per session for its answers.
- `server/needs-you.ts`: the paseo channel's provider: its listener and the RPC paseo's apps call.
- `shared/needs-you.ts`: the RPC contracts the app and the daemon share, and the item's shape.
- `server/plant.ts`: the one place the #55 tests' wrong programs are read; acceptance tests live in `tests/acceptance/55` and are never edited.

## What it may import

A plugin paseo installs alone: the daemon side imports only `node:` built-ins and its own `server/` and `shared/` modules, with `.ts` extensions and erasable syntax, since paseo runs the TypeScript as it is. It never imports `@getpaseo/*` or `zod` there, the hub, the CLI or a core package; it reaches the hub over its socket. The app side imports `react`, `@getpaseo/plugin/client` and `@getpaseo/plugin/client/ui`, which paseo's apps supply, and `shared/`.

## Deviations

- `package.json`: not private, no dependencies, and no `dist`: paseo's daemon loads `index.server.ts`, `server/` and `shared/` from the published package, and builds `index.client.tsx` for its apps.
- `shared/needs-you.ts`: the RPC contracts carry their own `parse`, `safeParse` and `parseAsync`, the three calls paseo makes on a contract's schemas, so the plugin needs no `zod` of its own.
- `index.client.tsx`: outside `tsconfig.json`, since this workspace has no React or paseo SDK types; paseo's build checks it. On a paseo with no sidebar views (0.15.0) it adds nothing.
- `server/plant.ts`: `DEEP_PASEO_PLANT` selects the wrong programs the #55 tests plant; only tests set it.
