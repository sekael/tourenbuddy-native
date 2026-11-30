# Tasks

## 1. Route step (web)

- [x] 1.1 History (`useHistory`: points, points between, the active step, `turned`) over every change; undo, redo, reverse and delete in the head with the native rules; verify `route-planner.test.web.tsx`: reverse runs the same path the other way and undo/redo step through it, a start removed from its row comes back with its point between, no reverse for a flown way down
- [x] 1.2 A tap selects a point between or a leg's dot (ringed), the next map tap moves it there; delete takes the selected one out; verify: a tap keeps the point, the bin removes it, undo brings it back, a map tap moves it
- [x] 1.3 Skip only while there is a step to go on to; verify both cases

## 2. Drawing (web)

- [x] 2.1 `remove(index)` and `clear()` in `use-track-drawing.web.ts`, `straight` in the leg router; verify `track-draw-panel.test.web.tsx`: a point between taken out joins its neighbours and undo restores it, a route's goal stays, clear undoes, a straight leg goes to the tap
- [x] 2.2 Tap selects (no loop by tapping the start), delete and clear in the panel, "Follow the trails"; verify the panel's bin, clear, switch and the status for a selected point

- [x] 2.3 Start and end on the line's ends while drawing: `drawnEnds` (map domain) for iOS, Android and the web form's Done; the web map's drafts for an open tour, a new tour's stage likewise, cancel restores; verify `drawn-track.test.ts` (a saved track's ends whatever start the tour had, none at the goal, a loop, a marked goal) and `draw-sheet.test.tsx` (a point past the end moves the end handle at once, Done sets the same ends)

## 3. Integration

- [x] 3.1 `npm run check` passes
- [ ] 3.2 Owner checks `npm run web` in desktop Chrome and at 360 px (DevTools): the route step's head (close, title, undo · redo · ⇅ · bin) fits, tap a pulled-out point → ringed, bin → gone, undo → back, tap a point then the map → it moves, ⇅ → start and end swap; drawing: tap a point → bin, "Clear" beside "To start", the switch off → straight legs; both heads fit at 360 px; open a saved tour → Edit → draw its track: drag the first point and draw past the end → the start and end flags follow at once (lighter, beside the saved ones), Done keeps them, × puts them back
- [ ] 3.3 Archive after `reverse-drawn-track`
