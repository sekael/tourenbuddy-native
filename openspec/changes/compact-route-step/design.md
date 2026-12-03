# Design

## D1: Two heights, opening small

`stepSheetOptions`, the sheet of the route step and of drawing, gets a small height of about 0.4
and a medium of about 0.6 of the sheet's full height, opening at the small one. The values are
tuned in the Simulator so that, at the default text size on an iPhone 15 or 17 Pro, the small
height ends just below the edit buttons (about a third of the screen) and the medium shows the
numbers and the options. Android's bottom sheet takes the same heights.

Fixed fractions, not a height fitted to the content: a sheet fitted to its content has one height
only, and the options need the second. On the smallest iPhones, or at the largest text sizes, the
small height cuts the card and the sheet scrolls; dragging up shows it whole.

## D2: The card

One card for both steps (`step-sheet.tsx`), in the page's header where the edit buttons sit
today: the step's summary, the next step in a caption line, and the edit buttons. The route
step's, top to bottom:

1. Start · goal · end side by side, drawn by React Native as the app's `Segments` are: each a
   button at least 48 pt tall with the step's icon and name, and under it the place's name (one
   line, cut with an ellipsis), "Loading…", "Required" or "Optional". The active one stands out
   as a selected segment (secondary container, bold), as the rows' tick did. A round trip's end
   shows the return icon. At the accessibility text sizes the three stack, one per line.
2. The next step: the rows' footer's first sentence (where to set off, where to, a selected point
   to move), in a caption line.
3. Undo, redo, reverse and delete (`EditActions`, unchanged).

The three rows go. Removing a set start or end, which their swipe and menu offered, stays with the
delete button: it removes the active point (the footer's hint says so), as on the web.

Below the card, at the medium height: the day pills (a trip), the numbers, a section with round
trip, skip and the next day (the rows as today) whose footer holds the remaining hints (selecting
a point or a leg's dot, the bin), and "Save GPX track".

The drawing's card: its numbers line (distance, ↑ climb, ↓ descent, time; before two points the
hint to tap the map, while the heights load "Loading the elevation profile…"), the next step
(what a tap does now: start, add, a selected point or dot to move), and the edit buttons. Below
it, at the medium height: the elevation profile, back to the start, clear, and "Save GPX track".
The profile leaves the card: at the small height it would take the map's room.

## D3: The search takes the room

Both steps have the search field in the bar's drawer and list results the same way (shared
`StepSearchResults`). The drawing searches as for a goal (summits and places first).


At the small height the keyboard leaves no room for results under the card. While the search
field holds a query, the card is not shown: the results follow the search field directly.
Choosing a result clears the query (as today), and the card comes back with the new point.

## D4: Framing above the sheet

`map-screen` frames above `height * 0.5` while any sheet is open. Both steps report their sheet's
height as it changes (shared hook): React Navigation's `sheetDetentChange` event gives the height's index, the
sheet turns it into points and sets the map store's `bottomInset` (declared, so far unused); the
map uses it in place of the half, and the sheet sets it back to 0 as it closes.

## D5: A searched place centres the map

In the route step choosing a result sets the active point there (as today); in drawing it sets
none, since a point there would join the line from its last point, however far. In both, it
requests a camera flight to the place (`requestCamera`, as the Map tab's search
sheet does) at the result's own zoom (`LocationResult.zoom`: 14 for a place, 16 for a stop, 17
for an address, 12 for a municipality). The flight centres it in the area above the sheet
(the map's padding, D4). Calm speed and Reduce Motion as every camera move (`map-integration`).

The route's own framing (map-screen frames the route whenever its extent changes) would undo
this at once: the new point changes the extent, and the line forming a moment later changes it
again. So the flight also sets a hold in the map store: while it is set, the step's framing does
nothing. A tap on the map (a new point, a moved one) lifts it, and the step's framing works as
before. Leaving the step lifts it too.

This differs from the mobile web app, which frames the whole route after a search: the issue asks
for the place.

## D6: The goal's icon

The goal gets the peak (`landscape`: Material Symbols' landscape, SF `mountain.2`), already the
detail page's icon beside the goal's height. Start keeps the ring and end the chequered flag (the
saved tour's end marker on the map, design D22 of `port-pwa-web`). Changing the goal rather than
the end: in German both flags say "Ziel" (the chequered one is the "Zielflagge"), and a peak is the
goal's place on this map, its search asking for "Gipfel, Ort oder Adresse". A saved tour's goal on
the map stays its activity circle; the peak shows where the goal is one of the route's points: the
route step's and drawing's handles, the card, the form's and the details' rows.
