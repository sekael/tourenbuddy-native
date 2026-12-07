# Proposal

## Why

The tours list (My Tours, Friends) shows tours in whatever order the database returns them: no
order the user can read or choose. With a few dozen tours, finding the next planned one or a tour by
name means scrolling the whole list. The Seasons view orders tours winter first, all year round, so
in summer the tours that fit now sit halfway down. Issue #67 asks for both: let users sort the
lists, and put the current season's tours at the top of the Seasons view.

## What Changes

- **Sorting the tours list (iOS, Android and web).** A "Sortieren" row at the top of the list, on
  both tabs, picks the order (native: the system menu with a checkmark; web: a select):
  - **Nächste zuerst** (default): tours still ahead (not yet ended, so a running multi-day tour
    too) from the soonest, then past tours from the most recent back. In a planning app the next
    tour is the one looked for; last weekend's follows right after.
  - **Name**: A to Z, ignoring case and accents, numbers in numeric order.
  Tours without a date (and friends' tours whose date the user may not see) come last, by name.
  Unnamed tours come last in name order. An outing's row sorts by the outing's name and its days.
- Fixed alongside (found in review): the native list kept its filters when closed and reopened,
  against "Search and filters reset when the list is left"; each opening now starts clean, the
  order kept.
- Rows show the planned date on both platforms (they already do in code; the specs still said
  they don't, from the PWA), so the date order is visible; a multi-day tour shows its span
  (2 to 4 December), so a tour running today reads as running (owner, in review).
- The choice applies to both tabs, stays when the list closes (unlike search and filters, which
  still reset) and is remembered on the device across launches.
- **Seasons view (all platforms).** Tours that suit the current season come first, then those of
  the next season, and so on around the year (in summer: summer, autumn, winter, spring); a tour
  suiting several seasons sorts by the nearest one. Tours without seasons stay last. Ties by name.
  The axis stays Winter to Autumn.

Not in this change (owner, 2026-12-03): no ascending/descending choice, no sort by height, grade
or creation date (rows show no height; the app has no creation date). More menu entries later.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `tour-list-view`: the list can be sorted by upcoming date or name; rows show the planned date.
- `calendar-view`: the Seasons view lists the current season's tours first.

## Impact

- Domain: a tour-order comparator (`features/tours/domain/`) and the seasons order
  (`features/calendar/domain/season-runs.ts`), both with tests.
- Presentation: the native tours sheet (`tours-sheet.tsx`), the web list
  (`tour-list-sheet.web.tsx`, which drops its own copy of `listEntries`) and the list's store
  (`tour-filters-store.ts`); the native Seasons chart and the web Seasons Gantt use the shared order.
- Storage: the sort choice in the device's key-value store (`expo-sqlite/kv-store`, as the language
  choice), `localStorage` on web. Stays on the device: no `docs/publishing.md` change.
- i18n: a handful of keys in `en.json` and `de-CH.json`.
- No backend, native config or dependency change: no rebuild of the dev build.
