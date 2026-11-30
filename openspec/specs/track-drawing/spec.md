# track-drawing Specification

## Purpose
Drawing a tour's track on the map from the tour form, the way the swisstopo app draws a tour: points
set by tapping, the line following the trails the map shows, live numbers, and the result saved as
the tour's GPX track.

## Requirements

### Requirement: Draw a track from the tour form

The tour form's track section SHALL offer "Draw on map" when the tour has no track and "Edit on map"
when it has one, in create, edit and suggest mode. Drawing SHALL collapse the form like a point pick
and show the map with a drawing panel; Cancel SHALL return to the form unchanged, Done SHALL return
with the drawing as the tour's track.

#### Scenario: Drawing a new tour's track

- **WHEN** the user creates a tour, taps "Draw on map", sets points on the map and taps Done
- **THEN** the form SHALL show the track as "Drawn track · <distance>" and save it with the tour

#### Scenario: Cancel keeps the form

- **WHEN** the user draws some points and taps Cancel
- **THEN** the form SHALL return with every field and the previous track as they were

#### Scenario: Done needs a line

- **WHEN** fewer than two points are set, or a leg is still loading
- **THEN** Done SHALL be disabled

### Requirement: Setting points

A tap on the map SHALL set a point and the line SHALL run to it from the previous point. A point
SHALL land on a way of the followed network within about 32 screen pixels (16 with a mouse, never
more than 250 m): of the ways about as near as the nearest, the one cheapest to reach, so the line
never runs past the point and back. Farther off it SHALL stay where it was set and its leg SHALL be
straight, without a notice: a straight line reads as one, as on any map.

#### Scenario: Tap on a trail

- **WHEN** hiking trails are shown and the user taps 10 m beside a trail
- **THEN** the point SHALL lie on the trail and the leg SHALL follow it from the previous point

#### Scenario: Tap in open terrain

- **WHEN** the user taps where no way lies within reach
- **THEN** the point SHALL stay there and its leg SHALL be straight, with no notice

#### Scenario: Tap between a road and a side path

- **WHEN** the tap lies between the road the line comes along and a side path joining it farther on
- **THEN** the point SHALL land on the road, without the line running to the side path's end and back

#### Scenario: A street stopping short of the trail

- **WHEN** a way's loose end stops within 30 m of a trail in the map data (a street ending at the
  square the trail crosses) and the next point lies along that way
- **THEN** the line SHALL cross the gap, not run round by the next junction and back

### Requirement: Moving points, loops and undo

A point SHALL be draggable with a finger or the mouse, showing straight legs while held and
following the network again when let go: on iOS and Android once selected by a tap, on the web from
a press on it. Undo and redo SHALL step through every change to the line's points, as "Undo, redo
and delete in every drawing step" lists them.

#### Scenario: Drag a point

- **WHEN** the user drags a point (on iOS and Android, a selected one) and lets go
- **THEN** both its legs SHALL follow the network to its new place, and undo SHALL put it back

### Requirement: Leg handles split a leg

Every leg at least about 40 screen pixels long SHALL show a small handle halfway along it, as the
swisstopo app does. Pulling a handle SHALL show a new point on straight legs while held; let go, the
point SHALL land like a tap and the leg SHALL become two, each following the network. A tap on a
handle SHALL set no point.

#### Scenario: Pull the line onto another path

- **WHEN** the user pulls the handle of a leg onto a parallel path and lets go
- **THEN** a new point SHALL sit on that path and both new legs SHALL follow the ways through it

### Requirement: Back to the start

The panel SHALL offer "To start": the line SHALL run back to its start the same way, exactly
reversed, in one undoable step — an out-and-back in one tap. It SHALL be disabled before the first
leg and once the line ends at its start.

#### Scenario: Out-and-back

- **WHEN** the user draws up to a summit and taps "To start"
- **THEN** the line SHALL return along the drawn way, the distance double and the descent the climb's

### Requirement: Map taps while drawing

While drawing, tour markers SHALL not take taps (a tap on one sets a point there) and double-tap
zoom SHALL be off; panning and pinch zoom SHALL work as usual.

#### Scenario: Tap on a tour marker

- **WHEN** the user taps a tour's marker while drawing
- **THEN** a point SHALL be set there and no tour SHALL open

### Requirement: The line follows the shown trail layer, then the map's ways

The line SHALL follow the marked hiking trails first when only hiking trails are shown, the ski
routes first when only ski routes are shown, and in every case go on along the base map's roads,
forest roads and paths; with neither layer shown it SHALL follow those ways alone. A leg SHALL be
straight only where no way lies within reach, over a far jump, where no ways load, or where the
ways connect only far round (over 2.5× the straight distance and over 500 m more).

#### Scenario: No layer shown

- **WHEN** neither layer is shown and the user taps beside a forest road
- **THEN** the point SHALL land on the road, the leg SHALL follow the ways, and the panel SHALL say
  the line follows roads and paths

#### Scenario: Ski route down to the road

- **WHEN** only ski routes are shown and the next point lies on the forest road below a route's end
- **THEN** the line SHALL follow the ski route to its end and go on along the road

#### Scenario: Ways meet only far round

- **WHEN** two points 1 km apart lie on paths that meet only by a 4.6 km detour
- **THEN** the leg SHALL be straight

#### Scenario: Switchbacks

- **WHEN** two points lie on one zig-zag path, 50 m apart straight and 300 m along it
- **THEN** the leg SHALL follow the path

#### Scenario: Trails can't load

- **WHEN** the network's tiles can't be had (offline, never cached)
- **THEN** the leg SHALL be straight and the panel SHALL say the trails couldn't load

#### Scenario: Far jump

- **WHEN** two points lie too far apart to search the ways between them
- **THEN** the leg SHALL be straight, with no notice

### Requirement: The activity decides with both layers

With both layers shown the line SHALL follow the ski routes when the tour's activities include ski
touring, splitboarding or ski mountaineering and not hiking or trail running, else the hiking
network.

#### Scenario: Both layers, ski tour

- **WHEN** both layers are shown and the tour's activity is ski tour
- **THEN** the line SHALL follow the ski routes

#### Scenario: Both layers, hiking and ski tour

- **WHEN** both layers are shown and the activities are hiking and ski tour
- **THEN** the line SHALL follow the hiking trails

### Requirement: The panel names what the line follows

The drawing panel SHALL show the two trail layer toggles, switching the map's layers, and say what
the line follows — and that the activity decided, when both layers are shown. While drawing, the
trail layers SHALL show faded so the drawn line stands out from the trails.

#### Scenario: Switching layers while drawing

- **WHEN** the user turns on ski routes in the panel while only hiking trails were shown
- **THEN** the map SHALL show both layers and the panel SHALL say which one the line follows

### Requirement: Live numbers and profile

The drawing panel SHALL show the line's distance, an estimated time, climb and descent, and an
elevation profile, updating after every change. Heights SHALL come from swisstopo's terrain profile
along the line; until they arrive, or offline, climb and descent SHALL show as unknown and the
profile area SHALL say so. The panel SHALL keep its height from the first tap on.

#### Scenario: Numbers after two points

- **WHEN** the user has set two points along a trail and the profile has loaded
- **THEN** the panel SHALL show distance, time, climb, descent and the profile with its lowest and highest height

### Requirement: Time estimate

The time SHALL follow the SAC rule: 4 km/h on the flat, 300 m/h up and 500 m/h down, the shorter of
horizontal and vertical time counting half; for a ski-touring activity the climb SHALL go at 400 m/h
and the descent at 1500 m/h. Times SHALL read as SAC writes them: minutes under an hour ("45 min"),
else hours and minutes ("2:05 h").

#### Scenario: A climb on foot

- **WHEN** the line is 4 km long with 600 m of climb on a hiking tour
- **THEN** the panel SHALL show 2:30 h

### Requirement: Time at the user's pace

Every time SHALL be taken at the user's pace, a factor on the rule's speed from 0.5 (tortoise) to
1.5 (hare) in steps of 0.1, 1.0 by default: the time divided by the pace. A pace SHALL always read
as a factor with one decimal and a times sign ("1.2×"), never as a percentage. A tour on lifts, bike or climbing
alone, or with a flown way, SHALL show no time.

#### Scenario: A faster team

- **WHEN** the user has set the pace to 1.2 and the line is 4 km long with 600 m of climb on a hiking tour
- **THEN** the panel SHALL show 2:05 h

#### Scenario: A flown way down

- **WHEN** the tour hikes up and flies down by paraglider
- **THEN** the panel SHALL show no time

### Requirement: Pace slider

Tapping the panel's time (a 44 px target) SHALL open and close a slider between a tortoise and a
hare with the factor beside it, in the status line's place, so the panel keeps its height and the
track stays in view. Moving it SHALL update the time at once, the figures staying on one line on a
360 px phone. Only the open slider SHALL show the tortoise and the hare; while closed, a pace off
1.0 SHALL show as its factor badge in place of the time's pace icon.

#### Scenario: Setting the pace before drawing

- **WHEN** the user opens the pace before the first tap and moves it to 0.8
- **THEN** the slider SHALL show "0.8×", and the time of the line drawn next SHALL be the rule's time divided by 0.8

#### Scenario: Pace open while drawing

- **WHEN** the user has drawn a track on a 360 px phone and opens the pace
- **THEN** the panel SHALL keep its height, the status line SHALL give way to the slider, and distance, time, climb and descent SHALL stay on one line and unchanged but for the time

### Requirement: Pace kept and shown

The pace SHALL be kept on the user's account, for every later drawing, after a reload and on every
device the user signs in on; set offline, it SHALL be saved once back online. The form's track, the
tour detail and the ski route card SHALL show a pace other than 1.0 as a small badge with its
factor beside the time, without tortoise or hare.

#### Scenario: Pace kept

- **WHEN** the user has set the pace to 1.2 and reloads the app
- **THEN** the next drawing SHALL time its line at 1.2, its time SHALL show the badge "1.2×", and the slider SHALL open at 1.2

#### Scenario: Another device

- **WHEN** the user has set the pace to 0.8 on the phone and opens the app on a laptop
- **THEN** the laptop SHALL time every tour at 0.8

### Requirement: Drawn track saved as GPX

On Done the drawing SHALL become a one-segment GPX track, straight stretches densified to at most
25 m, with a terrain height per point when the profile service answers and without heights
otherwise — through the same points either way. It SHALL take the same path as a picked GPX file: uploaded at once (staged offline),
filling an empty start and end from its ends, Save waiting until it is ready.

#### Scenario: Offline drawing

- **WHEN** the user draws offline and taps Done
- **THEN** the track SHALL be staged without heights and upload with the tour on reconnect

### Requirement: Editing an existing track

"Edit on map" SHALL open the drawing on the current track: a drawing from this form exactly as
drawn; an uploaded or saved track with its line unchanged and at most 10 of its turning points as
draggable points.

#### Scenario: Editing a saved track

- **WHEN** the user edits a tour with a saved track and taps "Edit on map"
- **THEN** the drawing SHALL show that track with draggable points, and Done without changes SHALL keep its line

### Requirement: Each way follows its activities
The route step and the drawing SHALL route each way (start → goal, goal → end) along the network of its own activities, by the PWA's priority: the ski routes on skis, else the hiking trails, the overlays shown while the tour has no activity. A way flown whole (the glider alone on it) SHALL go straight. The step SHALL say what each way follows, and leave the map's overlays as they were.

#### Scenario: Hike & fly
- **WHEN** the user plans a tour of hiking up and paragliding down from start over the summit to a landing in the valley
- **THEN** the way up follows the hiking trails, the way down runs straight from the summit to the landing, the step reads "Hinauf: Wanderwege · Hinunter: Luftlinie (geflogen)", and the saved track keeps both

#### Scenario: Activities picked after the route
- **WHEN** the user plans start, goal and landing before any activity, then picks hiking and paragliding in the form
- **THEN** the planned track's way down is flown straight before the tour can be saved, its way up keeps its trail; a file's or a saved tour's track stays as it is

#### Scenario: A ski tour follows the ski routes
- **WHEN** the user plans a tour whose activity is ski touring, with only the hiking overlay shown
- **THEN** the line follows the ski routes, and the overlays stay as they were (only hiking shown)

### Requirement: Following can be switched off
The route step's switch "GPX-Track speichern" ("Save GPX track") SHALL decide whether the tour has a track: on, the legs follow the ways (ski routes, then hiking trails, then other ways, else straight) and the line becomes the tour's GPX; off, the step draws no line, the tour keeps only its points, and Done takes any track it had away, an uploaded one too. It SHALL start on for a tour with a track and off for one without; a new tour's first plan starts on. The drawing's switch "Den Wegen folgen" SHALL turn following off, every new leg straight, and on again.

#### Scenario: No track by choice
- **WHEN** the user edits a tour with an uploaded GPX, switches "Save GPX track" off in the route step and taps Done
- **THEN** the form shows no track and the points where they were, and saving leaves the tour without a GPX

#### Scenario: A tour without a track
- **WHEN** the user opens the route step of a tour that has no track
- **THEN** "Save GPX track" is off, and Done adds no track

#### Scenario: Straight by choice while drawing
- **WHEN** the user switches "Den Wegen folgen" off while drawing
- **THEN** every new leg runs straight between its points, and switched on again the ways are followed as before

#### Scenario: Overlays at hand
- **WHEN** the user is in the route step or drawing and taps the "Skitouren" chip at the top of the map
- **THEN** the ski overlay shows on the map, the step and its points stay as they were, and another tap hides it

### Requirement: The route step's line can be shaped
In the route step, the user SHALL be able to move start, goal, end or a point between (each is named and measured anew), and the dot halfway along a leg to send the route through another point, with a drag that starts as soon as the finger moves on it, with no hold first and without panning the map. On every platform a tap selects the point or dot, and the next map tap moves it there; on iOS and Android only a selected one drags, on the web a press on any of them drags it. Points pulled out SHALL stay with the route when the user comes back to it from the form, and a saved route SHALL open in the step with its shape (its track cut at its points) until a point moves.

#### Scenario: The line follows the finger
- **WHEN** the user drags a point (or a leg's dot) across the map, on iOS and Android a selected one
- **THEN** the point follows the finger from its first movement, the line runs straight through the finger the whole way, the map stays still, and on the drop it is routed along the ways

#### Scenario: Send the route over another path
- **WHEN** the route from start to goal follows one valley and the user drags the leg's middle dot onto a path in the next one
- **THEN** the route goes through that point along the ways, and climb, distance and time update

### Requirement: A line has one start, one goal and one end
A tour's route and its track SHALL have exactly one start, one goal and one end: the start where the line begins, the end where it ends (none when it ends at the goal). Finishing a drawing or importing a GPX file SHALL set the tour's start and end to the line's ends, each named and measured anew when it moved. While a line is drawn, the map SHALL show its start and end where Done will set them, from the first change on, on every platform: on the web an open tour's show as drafts beside its saved points, as a picked point does, and cancelling the drawing puts back what showed before (owner, 2026-11-30).

#### Scenario: Drawing on past the end
- **WHEN** the user plans start, goal and end, then draws three more points beyond the end and saves
- **THEN** the tour's end is the last drawn point, named after its place, and the map shows one end flag where the track ends

#### Scenario: The end follows while drawing
- **WHEN** the user edits a saved tour's track and draws a point past its end
- **THEN** the end shows at the new point at once, before Done, and stays there after Done

#### Scenario: Cancel the drawing
- **WHEN** the user moves the line's first point while editing a saved tour's track and then cancels
- **THEN** the start shows where it was before the drawing

### Requirement: A drawn point goes with a tap
On every platform, while drawing and in the route step, a tap on a point or a leg's dot SHALL select it, however long the finger rested; a tap on the selected one SHALL release it (in the route step a start, goal or end stays the active point, which map taps set). A tap never removes a point and never closes a loop. While one is selected, the next map tap SHALL move the point there (a leg's dot: send the leg through there) and release it; without a selection a map tap sets a point as before. The selected point SHALL be marked clearly on the map, and the panel's hint SHALL say what to do next.

#### Scenario: Select a point by tapping it
- **WHEN** the user taps a point of the drawn line
- **THEN** the point is marked as selected, the line is unchanged, and no new point is set

#### Scenario: A slow tap
- **WHEN** the user rests a finger on a point for a second and lifts it without moving
- **THEN** the point is selected, as with a quick tap

#### Scenario: Move by tapping the map
- **WHEN** a point between start and goal is selected and the user taps elsewhere on the map
- **THEN** the point moves there, its legs follow the ways, and it is no longer selected

#### Scenario: A point between on the web
- **WHEN** on the web the route runs through a point pulled out of a leg and the user taps it
- **THEN** the point is selected and stays; the bin takes it out, and undo brings it back

### Requirement: The web draws a route in no activity's colour

On the web a line being drawn, its points and an unsaved route behind the form SHALL wear a dark pen
colour that no activity and no trail layer wears. The PWA drew swisstopo's red, which read as a hike
(owner, 2026-11-24). The saved tour wears its activities' colours.

#### Scenario: Planning a ski tour from a route

- **WHEN** the user plans a ski tour from a ski route on the web map
- **THEN** the route behind the form is drawn in the dark pen, apart from the blue ski routes and
  from the hiking red

### Requirement: A picked route wears the pen

A trail or ski route picked on the map SHALL be highlighted in the same dark pen, faint while
listed and full when chosen, on every platform. The PWA's orange read as the glider's (owner,
2026-11-24).

#### Scenario: Tapping a ski route

- **WHEN** the user taps a ski route on the map
- **THEN** the route is highlighted in the dark pen, apart from the blue ski routes and from the
  glider's orange

### Requirement: The terrain profile wears the route's activities

A terrain profile SHALL wear the route's activity colours, as its saved track does, never a fixed
red (owner, 2026-11-24): each way in the activities picked for it (up, down or both), switching at
the goal where the ways differ, banded where a way has several. Without an activity it is grey.

#### Scenario: Hike & fly

- **WHEN** a route's activities are hiking up and paragliding down
- **THEN** the profile is hiking-coloured up to the goal and glider-coloured after it

#### Scenario: An activity both ways

- **WHEN** ski touring goes both ways and paragliding down only
- **THEN** the profile is ski-touring-coloured up to the goal and banded in both colours after it

### Requirement: Undo, redo and delete in every drawing step
On every platform, the route step and drawing SHALL show undo, redo and delete side by side at the top of the sheet or panel, in reach at its lowest height on a 6.1-inch phone, as the swisstopo app does. The bar's "Back" SHALL keep leaving the step. Undo and redo SHALL step through every change to the line's points: set by a tap or a search, moved, pulled out of a leg, removed, the whole line reversed, cleared, and (in the route step) the round trip switched on or off; a point brought back SHALL keep its name and height, and a new change SHALL clear redo. Delete SHALL remove the selected point, its neighbours joined along the ways; in the route step a removed start or end is set anew by the next map tap. Delete SHALL be disabled without a selection, for a leg's dot and for the goal. All three SHALL be disabled while a change is still being routed.

#### Scenario: Delete a selected point
- **WHEN** the user taps a point between start and goal and then the delete button
- **THEN** the point goes, the line joins its neighbours, and the numbers update

#### Scenario: Undo a deletion
- **WHEN** the user deletes a selected point and taps undo
- **THEN** the point is back where it was and the line runs through it again; redo removes it again

#### Scenario: Undo a moved goal in the route step
- **WHEN** the user moves the goal to another summit and then taps undo
- **THEN** the goal is back on the first summit with its name and height

#### Scenario: Nothing selected
- **WHEN** no point is selected
- **THEN** the delete button is disabled

#### Scenario: Undo a reversal
- **WHEN** the user reverses the drawn line and taps undo
- **THEN** the line runs its first way again, with the same points and path; redo reverses it again

#### Scenario: Remove the start in the route step on the web
- **WHEN** on the web the user selects the start, taps its remove button, then undo
- **THEN** the start goes together with the points between pulled out on the way up, and undo brings both back

### Requirement: Reverse the drawn line
Drawing SHALL offer "Reverse direction" on every platform: on iOS and Android as a button beside undo, redo and delete, in the route step too; on the web beside "To start". The whole line SHALL run the other way, through the same points along the same path, without routing anything anew, in one undoable step. The start SHALL become the end and the end the start; the goal SHALL stay where it is. It SHALL be disabled before the first leg and while a leg is routed, and not offered when the way down ends in a flight (as "To start") nor, in the route step, for a round trip back the same way.

#### Scenario: A descent drawn the wrong way
- **WHEN** the user loads a GPX track recorded from the summit down to the valley, opens "Edit on map" and taps "Reverse direction"
- **THEN** the line runs from the valley up to the summit along the same path, its climb is the former descent, its distance is unchanged, and the profile rises toward the summit

#### Scenario: Start and end after Done
- **WHEN** the user reverses a line drawn from A over the summit to B and taps Done
- **THEN** the tour's start is B and its end is A, each with its name and height, and the goal is unchanged

#### Scenario: A loop the other way round
- **WHEN** the user reverses a closed loop
- **THEN** the loop runs the other way round from the same start, the points and path unchanged

#### Scenario: A planned route the other way

- **WHEN** on iOS the user plans valley A → summit → village C in the route step and taps "Reverse direction"
- **THEN** C is the start and A the end, each with its name and height, the line keeps its path, and undo brings the first way back

#### Scenario: A round trip

- **WHEN** the route step holds a round trip back the same way («Rundtour»)
- **THEN** it offers no "Reverse direction"

#### Scenario: Hike and fly
- **WHEN** the tour's way down is paragliding to a landing
- **THEN** the panel offers no "Reverse direction", as it offers no "To start"

#### Scenario: Nothing to reverse yet
- **WHEN** fewer than two points are set, or a leg is still being routed
- **THEN** "Reverse direction" is disabled

### Requirement: The web drags any point at once
On the web, a press on any point or leg's dot SHALL drag it at once, selected or not, the map held still, with the mouse and on touch; let go, it lands as a drag does on iOS and Android.

#### Scenario: Drag without selecting
- **WHEN** on the web the user presses a point and moves the pointer
- **THEN** the point follows at once, the map stays still, and on the drop its legs follow the ways

### Requirement: Clear the drawing
Drawing SHALL offer "Clear the drawing" on every platform while the line has a point: every point goes in one step, which undo takes back.

#### Scenario: Clear and undo
- **WHEN** on the web the user taps "Clear the drawing" and then undo
- **THEN** the line is gone, and undo brings it back with all its points
