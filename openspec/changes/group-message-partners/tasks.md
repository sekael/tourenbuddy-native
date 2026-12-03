# Tasks

## 1. Domain

- [ ] 1.0 `npx expo install expo-sms` (owner, on the Mac), then `review-up.sh --build`
- [ ] 1.1 `messagePhone(contact)` in `contacts/domain/utils/contact-actions.ts` (design D3);
  verify `contact-actions.test.ts`: primary first, an invalid or non-E.164 primary skipped for the
  next valid one, no phone → `null`

## 2. Presentation

- [ ] 2.1 "Message everyone" row in the owner's partners section of `tour-detail-page.tsx`
  (design D4, D5), keys in `en.json` and `de-CH.json`
- [ ] 2.2 Test the row's states: two reachable partners open the composer with both numbers and
  the text, a partner without number is named and left out, none reachable is disabled, one
  partner shows no row, a device that cannot send alerts, a second tap while opening is ignored

## 3. Integration

- [ ] 3.1 `npm run check` passes
- [ ] 3.2 Review in the Simulator: the row, its states and the "not available" alert
- [ ] 3.3 Owner, on an iPhone: the composer opens over the tour with the recipients and text, and
  closes back to it
