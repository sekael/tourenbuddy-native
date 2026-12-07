# Tasks

## 1. Sheet and cards

- [x] 1.1 Step sheet heights (design D1): small and medium, opening small, in
  `core/adaptive/sheet.tsx` (`stepSheetOptions`, web twin for the shared heights)
- [x] 1.2 Shared pieces in `tours/presentation/step-sheet.tsx`: the card (summary, next step, edit
  buttons), the search results, the sheet's height to the map (design D2–D4)
- [x] 1.3 Start · goal · end strip (design D2) in `tours/presentation/route-stops.tsx`: active
  marked, names, required or optional, stacked at the accessibility sizes
- [x] 1.4 `plan-sheet.tsx`: the card with the strip; the step rows gone; the remaining hints in the
  options section's footer; the card hidden while a search is typed (design D3)
- [x] 1.5 `draw-sheet.tsx`: the card with its numbers; the profile below; the search, moving the
  map only (design D2, D5)
- [x] 1.6 Update `plan-sheet.test.tsx` for the card; test the strip, the card's hiding while
  searching, and the drawing's search

## 2. Camera

- [x] 2.1 The sheet's height to the map store's `bottomInset` on `sheetDetentChange`, framed above
  it in `map-screen.tsx` (design D4)
- [x] 2.2 A chosen result flies to the place at its zoom and holds the step's framing until the
  next map tap (design D5); tests

## 3. Icons

- [x] 3.1 The goal's icon a peak (design D6): route step card, the map's handles, form and detail
  rows, the web's planner, form and fact rows

## 4. Integration

- [x] 4.1 `npm run check` passes
- [x] 4.2 Review in the Simulator; tune the two heights (design D1)
