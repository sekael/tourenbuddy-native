# Design

## D1: The route step is the only way to move start, goal and end

The edit form hands the route step its route as the creation form does (`StageRoute`): the points
with their names, and the track to go on from, a saved one loaded first (`currentTrack`, shared with
"Edit on map"). Done hands back what changed (`PointChange[]`) and the track (`trackChange`): the
form names and measures moved points as before. While the step is open, an open tour's points and
line show as drafts beside the saved ones (`previewGoal/Start/End/Track`); cancel puts back what
showed before. The creation form's "Change route on the map" opens its stage's route step as its
Pick buttons did.

## D2: An uploaded line is a drawing to edit

`trackFromLine` cuts a file at its turning points (at most ten); `withGoal` marks the goal on it.
The route step keeps each leg as the file ran while its two points stay, so opening and closing it
changes nothing; a moved point reroutes its two legs. A track that passes more than 200 m from its
goal can't be cut there and still opens as it is ("fixed"), its stops free: rare, and named as a
known limit in the code.

## D3: Off means no track

"Save GPX track" off makes `trackChange` hand the form a drawing of no points; the form then removes
whatever track it has, drawn, uploaded or saved. iOS and Android do the same in `commit()`
(`removeTrack`). On, an unchanged line hands nothing back, so a saved file isn't uploaded again.

## Not in this change

- `location-search` still describes the PWA's crosshair picker; on these clients the route step's
  search covers every point. Its rewrite belongs to the location-search port.
- Routing is unchanged: the priorities the owner asked for are what `snapNetworkFor` and
  `wayFollow` already do.
