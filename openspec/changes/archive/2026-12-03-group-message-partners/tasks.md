# Tasks

## 1. Domain

- [x] 1.0 `npx expo install expo-sms` (owner, on the Mac), then `review-up.sh --build`
- [x] 1.1 `messagePhone(contact)` in `contacts/domain/utils/contact-actions.ts` (design D3);
  verify `contact-actions.test.ts`: primary first, an invalid or non-E.164 primary skipped for the
  next valid one, no phone → `null`

## 2. Presentation

- [x] 2.1 "Message everyone" row in the owner's partners section of `tour-detail-page.tsx`
  (design D4, D5), keys in `en.json` and `de-CH.json`
- [x] 2.2 Test the row's states: two reachable partners open the composer with both numbers and
  the text, a partner without number is named and left out, none reachable is disabled, one
  partner shows no row, a device that cannot send alerts, a second tap while opening is ignored
- [x] 2.3 iOS date rows (`adaptive-lists-forms` delta): calendar in the list under the row, one
  open at a time, clear button on every date that may stay empty, value under the title at the
  accessibility text sizes; tests in `test/core/adaptive/list.test.tsx`

## 3. Integration

- [x] 3.1 `npm run check` passes
- [x] 3.2 Review in the Simulator: the row, its states and the "not available" alert
- [x] 3.3 Owner, on an iPhone: the composer opens over the tour with the recipients and text, and
  closes back to it
