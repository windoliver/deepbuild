# MultiDeviceAndChannels

A TLA+ model of three hub protocols shared by several people and devices (#4469), with each behavior moving one of them:

- `invite`: two redeems of one single-use invite (`packages/hub/src/people.ts`), with a power cut. `SingleUseInviteAtomic`: at most one redeem gets a credential.
- `revoke`: a person's credential revoked while two of their sockets are open (`packages/hub/src/server.ts`). `ImmediateRevocationDisconnect`: no frame is served once the credential is gone, and the revoke's reply leaves none of their sockets open.
- `channel`: one ask's thread on one channel (`packages/hub/src/channels.ts`), whose sends may time out whether or not the card landed, whose card may be redrawn, with one hub restart. `NoDuplicateChannelSendOnRestart`: a card that landed before the restart is never sent again after it, its revision never goes down, and a thread whose send was tried still reads tried.

`MultiDeviceAndChannels.cfg` is the hub's design; each other `.cfg` plants one wrong program, and TLC must find its invariant violated:

| Config | Wrong program | Violated |
| --- | --- | --- |
| `unlocked-redeem` | each redeem reads the invites, then writes them back | `SingleUseInviteAtomic` |
| `unsynced-redeem` | a spent invite is written without a sync, so a power cut brings it back | `SingleUseInviteAtomic` |
| `no-live-check` | a frame is served without reading whether its credential still counts | `ImmediateRevocationDisconnect` |
| `no-sever` | the revoke leaves the person's sockets open | `ImmediateRevocationDisconnect` |
| `ram-threads` | a thread's state lives in memory only | `NoDuplicateChannelSendOnRestart` |
| `tried-after-send` | `tried` is kept only once the send ends | `NoDuplicateChannelSendOnRestart` |
| `resends-timed-out` | a timed-out card is not kept, so the restarted hub sends it again | `NoDuplicateChannelSendOnRestart` |

Run it from this folder, with Java 11 or later as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`:

```sh
"$JAVA" -cp "$TLA2TOOLS" tlc2.TLC -workers 2 -config MultiDeviceAndChannels.cfg MultiDeviceAndChannels.tla
```

`TLC-RUN.txt` holds one run of each config.
