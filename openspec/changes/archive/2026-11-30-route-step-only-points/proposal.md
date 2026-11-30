# Proposal

## Why

On the web, a tour being edited moved its start, goal and end with the crosshair picker, one point
at a time, and its form offered nearby stops, remove buttons and a round trip of its own. None of
them looked at the GPX track, so the points drifted off it: a start in one valley, the track in
another. A new tour already sets them in the route step. The owner (2026-11-30): "remove the options
to set start/goal/end points individually with the old location picker, because it allows the
start/goal/end points to drift from the gpx track … the routes start/goal/end points are picked
through the same flow whether a new tour is created or existing one updated", and the change
"applies to native as well".

## What Changes

- **One way to move the points (web, iOS, Android):** the form shows start, goal and end and
  offers "Change route on the map", the route step. Gone from the form: the crosshair picker (web),
  the Pick/Change and remove buttons, the stop and history suggestions, "Set by hand" and "Round
  trip" (the route step has its own). Names and heights stay editable in the form.
- **A track stays an editable line:** a saved or uploaded GPX opens in the route step cut at its
  turning points, the stops on it; moving one reroutes the legs it touches, the rest keeps the file's
  shape (iOS and Android did this already).
- **"Save GPX track":** the route step's switch, until now "Follow the trails" / "Straight lines
  between the points", reads "Save GPX track". On, the line follows the ways as before (ski routes,
  then hiking trails, then other ways, else straight); off, the tour keeps only its points, and Done
  takes its track away, an uploaded one too. It starts as the tour is: on with a track, off without;
  a new tour's first plan starts on. The drawing keeps "Follow the trails".
- **A GPX file's ends are the start and end (web):** a picked file sets start and end to its ends
  (none at the goal, a loop's end at its start), as drawings already did and the app does; before,
  it filled only empty points.
- **Overlapping labels (web):** start and end swapped no longer print a saved and a draft label over
  each other: a draft on a saved marker's spot takes its place.

## Capabilities

### Modified Capabilities
- `tour-form-extended`: the points move in the route step only; "Round Trip Tour shortcut",
  "Start and end suggestions", "GPX fills empty points", "Start and end fold away until set",
  "Points from the track follow it" and "Start and end points in any order" go.
- `track-drawing`: "Following can be switched off" becomes the route step's "Save GPX track".
- `map-integration`: "Location picker with crosshair" goes; its suspended surface lives on in the
  route step.

## Impact

- Web: `tour-form.web.tsx`, `tour-info-sheet.web.tsx`, `tour-creation-dialog.web.tsx`,
  `map-page.web.tsx`, `route-planner.web.tsx`, `follow-switch.web.tsx`, `tour-detail-markers.ts`;
  deleted: `location-picker.web.tsx`, `crosshair.web.tsx`, `use-visual-viewport-top.web.ts`,
  `point-suggestions.web.tsx`, `swisstopo-stop-service.ts` and their styles and test.
- iOS and Android: `plan-sheet.tsx`, `follow-section.tsx`, `tour-form-screen.tsx`,
  `replan-track.ts` (`makeRoundTrip` goes).
- Locales: `map.plan.saveTrack`, `map.plan.editTitle` and `tours.form.changeRouteBtn` (web); the
  web keys only the removed controls used go.
- No backend change.
