# paseo channel

Needs you in paseo's phone and desktop apps, through DeepBuild's paseo plugin (`packages/paseo`), which listens on this channel's `api` and shows each item in its **Needs you** view. Paseo signs no answer yet, so this channel is no device: `kind: chat`, an answer counts only through the paseo daemon's server ID linked on the trusted path, and authority asks arrive view only.

- Provider: DeepBuild's paseo plugin in paseo 0.17.6, its recorded run `packages/conformance/fixtures/channel/paseo.json`.
- `~/.deepbuild/channels.json`: `"paseo": {"api": "http://127.0.0.1:<port>"}`; the plugin listens on that port.
- `POST /needs-you` with `{item}` → `{ack}`.
- `GET /needs-you/answers?after=<cursor>` → `{answers: [{thread_key, answer, account}], seen, cursor}`.
- Recorded with `node scripts/channel-record.mjs --channel paseo --ack ack --answers 300` while paseo's daemon runs the plugin, answering in the app's Needs you view.
