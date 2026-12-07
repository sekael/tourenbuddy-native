# Design

## D1: Messages, not WhatsApp

WhatsApp has no API or link that creates a group or opens a chat with several numbers (`wa.me`
takes one number; the Business API is server-side and cannot create a user's group). Messages can:
a message addressed to several numbers becomes a group conversation when sent. Sharing a text into
WhatsApp through the share sheet would only reach a chat or group that already exists, which is
not what the issue asks; left out.

## D2: `expo-sms`, not an `sms:` link

`SMS.sendSMSAsync(numbers, text)` from `expo-sms`: on iOS the system composer
(`MFMessageComposeViewController`) slides up over the tour and closes back to it; on Android the
messaging app opens. Several recipients are part of its documented API. Chosen by the owner over an
`sms:` link (`sms:/open?addresses=…`), which needs no dependency but relies on an iOS form Apple
does not document and leaves the app for Messages. Costs: a native module (rebuild), and the iOS
Simulator cannot show the composer (`isAvailableAsync()` is always `false` there), so the composer
is checked on an iPhone. Its result (`sent`, `cancelled`; Android always `unknown`) is not used.
Attachments (the tour's GPX) are possible later.

The tap asks `isAvailableAsync()` first; a device that cannot send messages gets an alert instead
of the composer. One tap at a time (a second tap while the composer opens is ignored).

## D3: Recipients

Each partner contact contributes its first valid E.164 phone, primary first
(`messagePhone`, the rule `buildContactActions` already applies). Partners without one are listed
by name under the row. Two contacts cannot share a number (`contact_methods_value_unique_per_user`),
so recipients need no de-duplication.

## D4: Title of the conversation

Neither platform lets an app name a conversation. The pre-filled text is the tour's name (or the
app's "unnamed tour") and, when set, the planned date or multi-day span as the detail page's hero
formats it, joined with " · ". The user may name the group in Messages.

## D5: Placement and states

The row sits last in the partners section of the owner's tour detail (iOS and Android share
`tour-detail-page.tsx`), icon `chat`, shown with two or more partners:

- every partner reachable: no subtitle;
- some missing: subtitle "Ohne Nummer: A, B";
- none reachable: row disabled, subtitle "Noch keine Telefonnummern – ergänze sie bei den
  Kontakten".

A device that cannot send messages, or a composer that fails to open, shows an alert
("Nachrichten nicht verfügbar").
