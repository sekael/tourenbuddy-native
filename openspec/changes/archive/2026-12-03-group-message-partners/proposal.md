# Proposal

## Why

A tour with several partners needs one conversation: who drives, when to meet, what to pack.
Today the owner opens each partner and writes to them one by one (issue #65). The app already
knows the partners and their phone numbers, so it can start that conversation in one tap.

The issue asks whether WhatsApp can do it, with Messages as the backup, and whether the group's
title can be the tour's name (and date). Findings:

- **WhatsApp: not possible.** WhatsApp offers apps no way to create a group or to open a chat with
  several people: its link (`wa.me`) opens one person's chat, and groups are created only inside
  WhatsApp. Its Business API is server-side and cannot create a user's group either.
- **Messages: possible.** The system Messages app opens a new message addressed to several numbers
  at once; sending it starts the group conversation (iMessage, or MMS for non-iPhone partners).
- **Group title: not possible.** Neither iOS nor Android lets an app name the conversation it opens.
  The message is instead pre-filled with the tour's name and, when set, its date, so the group's
  first line says what it is about; the user can still name the group in Messages.

## What Changes

- On the owner's tour with two or more partners, the partners section ends with a row
  "Nachricht an alle" (Message everyone). A tap opens the system's message composer over the tour
  (Android: the messaging app) with every partner that has a phone number as recipient and the
  text "<tour name> · <date>" filled in, ready to edit and send. Sending or cancelling returns to
  the tour.
- Partners without a phone number are named under the row ("Ohne Nummer: Markus Auer"), so the
  owner knows who will not get the message. When none has a number, the row is greyed out and says
  so.
- iOS and Android only (the web app is unchanged). A friend's tour shows no such row: the user
  does not hold the other partners' numbers.
- No WhatsApp action, no group naming (see Why).
- Shipped alongside (issue #64, owner decisions in review): on iOS, date rows open their
  calendar in the list under the row instead of a floating popover, one at a time; every date
  that may stay empty has a clear button; a tap on an empty date fills in today and opens it.

## Capabilities

### New Capabilities
- `tour-partner-message`: messaging all of a tour's partners at once from the tour.

### Modified Capabilities
- `adaptive-lists-forms`: date rows open their calendar in the list and can be cleared.

## Impact

- Presentation: the native tour detail's partners section (`tour-detail-page.tsx`); the iOS
  date row (`core/adaptive/list.ios.tsx`), used by the tour form and the tour filter.
- Domain: a partner's number to message, next to the contact's call and WhatsApp links
  (`contacts/domain/utils/contact-actions.ts`), with tests.
- i18n: five keys in `en.json` and `de-CH.json`.
- New dependency `expo-sms` (Expo module, `npx expo install expo-sms`): a native rebuild of the
  dev build and a new store build. No permission, no config plugin, no backend change.
- Nothing is collected or sent by the app: the user sends the message in the system composer, and
  `expo-sms` reports only whether it was sent (unused). No `docs/publishing.md` or App Privacy
  change.
- The iOS Simulator cannot send messages (`isAvailableAsync()` is always `false` there): the
  composer is checked on an iPhone.
