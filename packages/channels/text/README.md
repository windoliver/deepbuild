# text channel

Text messages through Twilio, carrying only the item's link. A text takes no answers.

- Provider: Twilio's Messages API, its recorded run `packages/conformance/fixtures/channel/twilio.json`.
- `~/.deepbuild/channels.json`: `"text": {"api": "https://api.twilio.com", "secret": "secret:channels/text", "auth": "basic", "user": "<Account SID>", "from": "<Twilio number>", "to": "<your number>"}`; the auth token goes in with `deep secret add channels text`, and the hub sends it as HTTP Basic with the Account SID.
- `POST /2010-04-01/Accounts/<Account SID>/Messages.json` with the form `To`, `From`, `Body` → `{sid}`; the ack is `sid`.
- Recorded with `DEEP_CHANNEL_TOKEN=<auth token> node scripts/channel-record.mjs --channel text --ack sid`.
