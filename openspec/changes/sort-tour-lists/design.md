# Design

## D1 Sort after search and filters, on the rows

`listEntries` folds an outing's segments into one row. Sorting tours before folding would place an
outing by one segment's name while the row shows the outing's name. So the rows are sorted after
folding: per row a name (`outingDisplayName` for an outing) and a span (`outingSpan` for an outing,
else `plannedDate` to `endDate ?? plannedDate`). One pure function, `sortEntries(entries, sort,
today)`, next to `listEntries` in the list's store module (plain TypeScript, no React). The web list
drops its inline copy of `listEntries` for the shared one.

"Nächste zuerst": a row is ahead when its span's last day is today or later, compared by local
calendar day (`getFullYear/Month/Date`, as the calendar's `dayKey` places tours on days). Ahead rows
by first day ascending, then past rows by first day descending, then undated rows. Ties by name.

## D2 One choice for both tabs, outside the per-tab state

`sort` lives at the top of `useTourFiltersStore` (next to `tab`), not in `TabState`: `reset`,
`clearAll` and `showFriendTours` rebuild `TabState`, so the choice survives them for free.

## D3 Remembered on the device

`tour-sort-choice.ts` reads and writes the key `tours-list-sort` in `expo-sqlite/kv-store`
synchronously, as `core/i18n/language-choice.ts` does; `.web.ts` uses `localStorage` (the store
module is bundled on web too, and the kv store is not used there). The store reads it once for its
initial state and `setSort` writes it. An unknown stored value falls back to the default.

## D4 A picker row, not a bar button

The sheet's bar is full by spec ("An uncrowded bar": Filters, Mine | Friends, Add). The sort is a
`PickerRow` (system menu picker, checkmark built in) in its own section above the rows, shown only
when there are rows. Web: the same row above the rows, a native `<select>` styled as the calendar
sync settings' select, so the header's height stays the same on both tabs.

## D5 Names compare with one collator

`Intl.Collator(undefined, { sensitivity: 'base', numeric: true })`, created once: case and accents
ignored, "Tour 2" before "Tour 10". Null names last.

## D6 Seasons order from the current season

`seasonOrder(tours, current)` in `season-runs.ts`: per tour, the smallest
`(index(season) - current + 4) % 4` over its tagged seasons on `SEASON_AXIS`; untagged last; ties
by name with the same collator rule. The native chart and the web Gantt both call it with the
current season index (December = winter = 0).
