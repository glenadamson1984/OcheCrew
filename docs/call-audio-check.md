# Call audio verification

Calls reserve an audio channel but keep the local microphone off until the player explicitly enables it. The answering peer first accepts the offer, then reuses its offered audio transceiver; creating a separate audio transceiver before accepting the offer leaves that sender outside the negotiated connection.

Incoming video is muted and audio is played through a separate audio element. If the browser blocks sound, the call exposes **Play opponent sound**. Incoming track unmute and playback pause events also retry or expose that control. Camera switching does not request microphone permission. Leaving stops both local capture tracks.

## Automated checks

- `npm test` runs the existing league/email tests and audio-negotiation regressions.
- `node --test --test-isolation=none league/*.test.mjs` reports each individual test.
- The local two-page browser check used real SDP offer/answer with synthetic media, confirming exactly one `sendrecv` audio transceiver on each side, optional mic capture, sender attachment, playback fallback, mute/unmute and capture cleanup.
- The managed Cloud browser blocks direct WebRTC UDP traffic. Browser control/negotiation checks are not evidence of end-to-end audible transport on physical devices.

## iPhone and Fire HD retest

1. Refresh both devices so they load the updated call code, then leave and rejoin the same fixture.
2. Each player chooses **Turn mic on**. Granting camera permission alone does not enable the mic.
3. If **Play opponent sound** appears, tap it on the receiving device and check its media volume.
4. Test speech in each direction at a normal volume when practical, then mute and unmute. Local mic-test detection alone does not establish remote playback.

## Email status

`MEMBER_SMTP_PASSWORD` is sensitive and scoped to production. The live readiness endpoint returned 204, and the user ran the admin mailbox checker and reported a successful login. That verifies SMTP connection/authentication without sending a message. The user subsequently confirmed receipt of the admin registration alert. A separate welcome message for the new player is now sent after their first verified profile save. Existing older member profiles do not create a fresh join alert. Do not expose or copy mailbox credentials into this repository.

## Player welcome email

The signup endpoint sends two separate messages: the fixed admin notification, containing no profile details, and a welcome message addressed only to the verified email returned by Firebase's server-side account lookup. The welcome includes fixtures, profile and guide links, both text and HTML, and a support reply address. Request-body addresses and content are ignored. Each message is attempted independently; sanitized per-message outcomes are logged without email addresses, IDs, tokens or SMTP error text.

The existing one-time join claim is retained to prevent repeated signup notifications; this does not add a durable delivery outbox or retroactively welcome already-claimed registrations. SMTP acceptance is distinct from inbox delivery. The admin page has an explicit **Send me a welcome test** action, restricted server-side to a verified admin and addressed only to that admin's verified email. It does not spend a registration claim or notify another recipient. The mailbox connection checker still sends no messages. All development tests mock SMTP and Firebase and do not email real users.
