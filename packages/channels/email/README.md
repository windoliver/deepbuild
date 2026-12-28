# email channel

Email through Resend: each item, with its link, from your sending address to your mailbox. Email takes no answers.

- Provider: Resend's API, its recorded run `packages/conformance/fixtures/channel/resend.json`.
- `~/.deepbuild/channels.json`: `"email": {"api": "https://api.resend.com", "secret": "secret:channels/email", "from": "<sender>", "to": "<your address>"}`; the API key goes in with `deep secret add channels email`.
- `POST /emails` with `{from, to, subject, text}` → `{id}`; the ack is `id`.
- Recorded with `DEEP_CHANNEL_TOKEN=<API key> node scripts/channel-record.mjs --channel email --ack id`.
