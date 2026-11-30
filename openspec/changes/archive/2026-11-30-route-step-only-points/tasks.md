# Tasks

## 1. Web

- [x] 1.1 Labels: a draft start or end on a saved marker's spot takes its place; verify `tour-detail-markers.test.ts` (swapped start and end print two markers)
- [x] 1.2 Form: start, goal and end read-only, "Change route on the map"; no picker, suggestions, remove, round trip or "Set by hand"; a picked GPX sets start and end to its ends; a drawing of no points removes any track; verify `tour-form.test.web.tsx`
- [x] 1.3 Map page: the edit form's route step (saved track loaded and cut at its turns, previews live, cancel restores, Done hands picks and track back); the crosshair picker and its search layout deleted
- [x] 1.4 Route step: "Save GPX track" out of the folded options, its status beside it; off draws no line, an uploaded one neither; verify `route-planner.test.web.tsx`

## 2. iOS and Android

- [x] 2.1 Route step: "Save GPX track", starting as the tour is; off, Done removes the track, uploaded too; verify `plan-sheet.test.tsx`
- [x] 2.2 Form: the round-trip row goes (`makeRoundTrip`)

## 3. Integration

- [x] 3.1 `npm run check` passes
- [ ] 3.2 Owner checks `npm run web`, desktop and 360 px: open a tour with a GPX → Edit → "Change route on the map": the track and its points show, move the start → only its leg reroutes, Done → the form shows the new start, Save; again with "Save GPX track" off → Done → the GPX row is empty, Save → no track; swap start and end (⇅) → one label each
- [ ] 3.3 Owner checks the iOS Simulator: a tour with an uploaded GPX → Edit → "Change route on the map" → the switch reads "Save GPX track" and is on; off → Done → the track row says none; a tour without a track → the switch starts off; the form has no "Round trip" row
- [ ] 3.4 Archive after `web-track-edit-parity`
