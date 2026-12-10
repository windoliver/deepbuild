# chat channel

Slack, through its Web API with your bot's token. A reply in an item's thread that is an option's number, id or label answers it, and the replying Slack user is the account it links.

- Provider: Slack's Web API, its recorded run `packages/conformance/fixtures/channel/slack.json`.
- `~/.deepbuild/channels.json`: `"chat": {"api": "https://slack.com", "secret": "secret:channels/chat", "to": "<channel ID>"}`; the bot token (scopes `chat:write` and `channels:history`, or `groups:history` for a private channel) goes in with `deep secret add channels chat`.
- `POST /api/chat.postMessage` with `{channel, text, thread_ts?}` → `{ok, ts}`; the ack is `ts`.
- `GET /api/conversations.replies?channel=<to>&ts=<ts>` → `{ok, messages}`.
- Recorded with `DEEP_CHANNEL_TOKEN=<bot token> node scripts/channel-record.mjs --channel chat --ack ts --answers 300`, answering `yes` in the thread it posts.
