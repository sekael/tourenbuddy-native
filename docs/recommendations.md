# Tour recommendations

Architecture of the recommendation engine (#88). Its first job is a quick overview of **where to go
on a given day**; comparing tours comes second (owner, 2026-12-17). It judges the user's saved
tours from the weather forecast at their places, the SLF avalanche bulletin, the snow, the season
and the activity, and groups them into areas. Read this before changing a rule, a data source,
the refresh or where the engine runs.

## What users see

- **My Tours → "Where to go today and tomorrow"** (native and web, above the list, always there):
  for today and tomorrow the area of the best recommended tour ("Today: Simplon"), how many of the
  day's recommendations lie there and for which activities, and that tour's score. With no
  recommendation: "no recommendation", conditions don't suit outdoor activities. A row opens that
  day; "Other days and all tours" opens today.
- **The recommendations for a day:** the next 7 days to pick from, then the tours worth a closer
  look that day, the highest score first, **at most five**; poor tours are never listed (owner,
  2026-12-18). Each row: its name, area, activity and score; the weather, the danger and the rest
  are on the tour (owner, 2026-12-23). A day with none shows no list, only that conditions don't
  suit outdoor activities. A tour opens its detail on that day.
- **At the top of a tour's sheet** (owner, 2026-12-23, `ConditionsSummary`): the score, the verdict in
  words and the day picked on the chips below, in sight with the sheet low, next to the map. One
  order everywhere: stage switcher, height, date and route numbers, the score, activities and seasons,
  the profile. The web phone sheet opens at half the screen like the app's, higher for a stage or a
  low window, its buttons in one row.
  Summary and section share one day (`useTourReport`). Without a forecast it offers Retry.
- **Every tour's status:** each open tour in My Tours carries its status (good, mixed, poor) for its
  planned day in the forecast, else today; friends' tours too, under Friends (owner, 2026-12-19,
  O-18), though only the user's own are recommended (O-17).
- **Status colours, no icons:** dark green good, bright amber mixed, red poor. Where a score shows
  (the overview, the recommendations, a tour's verdict), its ring has the colour, with no dot beside
  it (owner, 2026-12-23); the day chips and My Tours' rows have a dot
  (owner, 2026-12-18: dots, not bars, which sat badly in iOS lists and small chips). The three differ in lightness as well as hue (`statusGood/Mixed/Poor` in the tokens, the
  web's `--color-status-*`), so mixed never reads as poor on a small dot (O-6: the earlier dark
  amber was as light as the red); `test/core/theme/tokens.test.ts` keeps them apart.
- **Conditions' icons** take the same colours: a factor that makes the day mixed is amber, poor
  red; a good one, or one only said (info), green (O-9).
- **The recommendations for a day** open on the day chips, no date heading above them (O-7).
- **Profile → Recommendations:** the user's own limits per activity (below, "Your own limits").
- **The score** (owner, 2026-12-19, O-21), shown on the tour's conditions and on each
  recommendation:
  - **How it looks:** a ring in the verdict's colour, filled to the score, with the number inside
    (O-22). On iOS it is the system's circular gauge.
  - **Its range follows the verdict:** good 67–100, mixed 34–66, poor 0–33.
  - **Within the range**, the score falls the nearer the factors come to the limits, each by its
    weight for the activity. The recommendations are ordered by it.
  - This is the panel's hybrid: the verdict stays the worst factor (`.review/scoring/summary.md`;
    `docs/recommendation-engine.md`, "The score").
- **Profile → Help → "How recommendations work"** (native and web, O-21) describes the general
  approach without the arithmetic (owner, after round 12):
  - the colour comes from the worst factor;
  - the score falls as factors near your limits, each by its weight;
  - the three ranges, one plain example and the weights per activity;
  - and a way to the limits. "Help" also holds the app tour and
  feedback, which moved there from "Account".
- **App tour:** its index has "Recommendations" (opens the day view) and "Your own limits" (opens
  Profile → Recommendations); the web tour has a step on the profile's row that tells the whole of
  it (O-11).
- **A tour's detail → Conditions** (own and friends' tours, not done ones): the verdict for a day (the
  one picked in the recommendations, else its planned day, else today) with the area and height,
  the 7 days to pick from, every factor with its numbers, the avalanche danger as SLF shows it,
  "planned for …" when the plan lies beyond the forecast, links to MeteoSwiss's local forecast
  ("Local forecast for Lütschental (712 m)", O-10), the SLF bulletin (naming the region), SLF snow maps and Open-Meteo, where the numbers
  come from and when, and the disclaimer.
- Loading, failed (with Retry; it names the connection only when the device is offline, else the
  services aren't answering, round 18), "not current, could not be updated" (stored data older than 6 hours shown offline),
  and the avalanche part's "from the bulletin for …" (a day it doesn't cover yet), "unavailable"
  and "no danger level here" are all said in words.

## Where it runs: on the device

```
app opens / tours change ─▶ conditions-store.refresh ─┬─▶ Open-Meteo (one request per 50 places)
          ▲                       │                    └─▶ SLF bulletin GeoJSON (ratings only kept)
          │                       ▼
  stored per user         entity cache `conditions-2:<uid>`
                                  │
tours ─▶ useTourConditions ─▶ domain/conditions.ts ─▶ tourConditions → assessDay → factors, verdict
                                  │                    areasOnDay → areas per day
                       data/regions.ts (bundled SLF outlines) → regionAt → area
                                  ▼
 presentation: recommendations-page.tsx (overview, day view), conditions-section.tsx (detail),
               web/conditions.web.tsx (the same for the web)
```

- `src/features/conditions/domain/conditions.ts`: the engine. Pure TypeScript, no React, no
  fetching: the same rules on iOS, Android and the web, tested in `test/features/conditions/`.
- `data/forecast-service.ts`, `data/bulletin-service.ts`: the two sources, parsed with Zod; a shape
  they don't know is an error, never a guess. `data/report-links.ts`: the official pages, and the
  postal-code lookup for MeteoSwiss's local forecast.
- `data/slf-regions.json` (95 kB, from `scripts/slf-regions.mjs`): the 149 SLF warning regions'
  outlines as SLF draws them (points rounded to ~10 m). Bundled, so areas work in summer, offline and without a bulletin.
- `presentation/stores/conditions-store.ts`: what is stored, when it is fetched again (below).
- `presentation/factor-text.ts`: the words, numbers and icons for each factor and the
  recommendation rows, shared by both UIs. Area names: `conditions.areas.<id>` in the catalogs.

### Why on the device (and not a Worker or the database)

| | On the device (chosen) | Worker cron + table |
| --- | --- | --- |
| Cost | none: two free public APIs, no backend | a cron, a table, RLS, a migration, Worker deploys |
| Freshness | the refresh below | as fresh as the cron |
| Privacy | SLF learns nothing; Open-Meteo sees the device's IP and the tours' places | only our servers see places |
| Offline | the stored data, marked as not current | the last result |
| Store builds | rules change with each app release | rules change server-side at once |

Move it to the Worker when one of these becomes true: push notifications about conditions
("Saturday looks good for Simplon"), a rule that must change without an app release, MeteoSwiss's
own local forecasts as the source (below), or Open-Meteo's free limits (10'000 calls a day per IP).

## Refresh (owner, 2026-12-17)

Forecasts and the bulletin are stored per user on the device (entity cache, gone at sign-out) and
shown at once. The store starts with the session and fetches nothing before the stored data is read
back (the tours loading first had every start refetch everything, round 19). It fetches again:

- when the app opens (comes to the foreground) and the stored data is **older than 6 hours**:
  every place of the user's open tours;
- the **bulletin** also once SLF has published a new one, even within the 6 hours: at its own
  `nextUpdate` (08:00 and 17:00), or, when a bulletin names none, at 08:00 and 17:00 local time;
- when a tour is added or moved: only the places that have no forecast yet;
- the Friends list or a friend's tour opened: their places, once;
- pull to refresh and Retry: everything, however fresh. On Android, My Tours and the day view sit in a
  bottom sheet, which has no pull to refresh: the sheet takes a pull at the top, and the refresh
  wrapper made it collapse instead of scrolling back up (O-23). There, coming back to the app and
  Retry refresh. Android's sheets drag alike (`ScreensBottomSheetBehavior` in
  `patches/react-native-screens+4.30.1.patch`, owner's decision after round 14): the sheet looks for
  its list again at every touch (Material's looked only when it laid itself out, so after a page
  opened inside it, a tab switch or a list replacing its loading state, a drag down collapsed the
  sheet instead of scrolling back up); a list that fits is no list to it, so a drag on it moves the
  sheet; and a drag that starts on a scrolled list only scrolls, stopping at the top instead of
  going on to move the sheet. Whether a drag down at middle height closes the sheet depends on its
  length and speed, as in Material. Each sheet rests at the same middle height: react-native-screens
  heard the status bar's height only after sizing a sheet, and the middle height dropped by half the
  status bar once a keyboard had opened (round 15); `SheetDelegate` now reads it from the window.

## Data sources

| Source | What | Terms | Requests |
| --- | --- | --- | --- |
| Open-Meteo (OpenMeteo GmbH, Bürglen UR) | point forecast, MeteoSwiss ICON-CH1/CH2 (`meteoswiss_icon_seamless`, about 5 days) first, `best_match` for the days after; the snowpack past MeteoSwiss's reach carries on from its last day plus new snow (HE-8: `best_match` alone stitched models whose snowpacks disagreed, 15 → 0 → 76 cm at one place); daily weather code, min/max temperature, precipitation, snowfall, gusts, mean wind and its direction; hourly snow depth and freezing level (noon); the 3 days before too | free for non-commercial use (the app is free and non-commercial), CC BY 4.0: attribution with a link | one per 50 places, 7 days + 3 days before, `timezone=Europe/Zurich`, `elevation` = the place's height |
| SLF (WSL Institute for Snow and Avalanche Research) | `https://aws.slf.ch/api/bulletin/caaml/<de|en>/geojson`: every warning region's danger level, subdivision, problems, core zone text, next update | CC BY 4.0, a visible reference to the SLF with a link | as above, ~130 kB compressed |
| SLF region outlines | bundled, from the same GeoJSON | CC BY 4.0 | none |
| SLF snow depth map | `https://snow-maps-hs.slf.ch/public/hs/map/HS1D/<day>/geojson`: the map White Risk shows (SLF's snow-hydrological model, about 440 stations assimilated, 250 m), six nested classes (5, 20, 50, 80, 120, 200 cm); November to June, out around 07:00 | CC BY 4.0 (SLF data service), "Source: SLF" | one a day (the day before's until today's is out), ~200 kB compressed |
| AlpineMeteo snow stations | `https://alpinemeteo.com/data/hs.json`: every station's snow depth now, with position and height; named from the bundled `data/snow-stations.json` (`scripts/snow-stations.mjs`: AlpineMeteo's ~1000 stations that measure snow, SLF's 135 IMIS stations left out) | shown as open data by AlpineMeteo (Stefan Moosbrugger, Holzgau AT); written permission asked before release | with the map, ~50 kB compressed |
| swisstopo | postal localities within about 500 m of a tour's start (ski) or goal, for the MeteoSwiss link | free geodata | one per tour opened, once a session |
| MeteoSwiss local forecast places | bundled (`data/meteoswiss-heights.json`, `scripts/meteoswiss-heights.mjs`): the height MeteoSwiss forecasts each postal locality for, by postal code and swisstopo's additional digits (381600 Lütschental, 712 m) | Open Government Data, "Source: MeteoSwiss" | none |

**Places.** Every tour: its goal, at its height, and its start when set (heat in the valley). A tour
with a ski activity also: its end when it is somewhere else than the start and the goal (owner,
2026-12-17: "in different valleys, there might be vastly different snow conditions"), and a flight or
a bike tour too: "a flight or ride might take you through vastly different weather areas" (owner,
2026-12-19, O-19). Each place goes out as
saved, to about 10 m: rounded to 0.01° (about 1 km) it could land in the neighbouring model cell (a
summit read 79 instead of 94 cm), and tour places are planned objectives, not where anyone is or
lives (owner, O-15).

**MeteoSwiss open data** (checked 2026-12-17). MeteoSwiss publishes under EMOTA art. 10 as open
data, free for any use including commercial (CC BY 4.0, "Source: MeteoSwiss"). Its local forecasts
(about 6'000 points: postal codes, peaks, huts, stations) come as one CSV per parameter holding
every point, ~33 MB each, updated hourly, and the terms forbid excessive repeated downloads; they
hold no snow depth or snowfall. They need a server that downloads them and serves our points, so the
app keeps Open-Meteo, which serves MeteoSwiss's own ICON-CH model, and links MeteoSwiss's local
forecast page for each tour.

- **Accuracy.** Temperatures are corrected to each place's height; precipitation is the model's
  grid cell's (1–2 km). Snow depth is measured or mapped where it can be (below, "Snow depth").
- **The bulletin's day.** It is published at 17:00 for the next day and updated at 08:00. The days it
  doesn't cover take its rating until a new one is out (Rules). A bulletin whose day has passed
  (summer, last season) counts as none.
- **Region and area.** The goal's SLF warning region comes from the bundled outlines; the area is
  SLF's own grouping one level up (`CH-4232` Südliches Simplon Gebiet → `CH-423` Simplon), 42 areas
  named in the catalogs. A tour outside every region stands alone in the overview.

### Snow depth (owner, 2026-12-21)

A weather model's snow is its 1 km cell's, with no measurement in it: on 21 December it put 97 cm in
Simplon Dorf, where SLF's map had 5–20 cm and the village's station 30, and 86 cm at Gimmelen above
Mürren (map 5–20 cm, Mürren's station 42). So the snow at each place today comes, in this order,
from (`domain/snow.ts`):

1. **ExoLabs** (satellite and stations, 20 m; what Skitourenguru shows): the owner's first choice,
   not used yet. Its point values come only through a customer's server credentials, and its terms
   allow personal use only: the owner asks ExoLabs for a licence (then a Worker route holds the
   credentials).
2. **A station close by:** within 3 km and 200 m of height (the same slope or valley floor), the
   nearest by distance plus height (100 m weigh as 1 km). In Switzerland SLF's manual stations, read
   today (SLF's Measurement API, CC BY 4.0, through the Worker's `/snow/study-plot/*`: the API sends
   no CORS headers and, by SLF's terms, isn't sized to serve every device); abroad AlpineMeteo's
   (`alpinemeteo.com/data/hs.json`, straight from the device; no licence of its own, the data it
   shows as open; its Swiss stations are SLF's and left out, `scripts/snow-stations.mjs`). SLF's
   automatic IMIS stations are left out: they often sit in hollows that collect more snow than
   exposed or valley places hold (owner). Either network alone still counts when the other fails.
3. **SLF's snow depth map** (what White Risk shows), inside SLF's warning regions: the model's value
   where it lies in the map's class, else pulled to the class (just under its top, or its bottom).
   Outside the regions no class means no map, not no snow.
4. Else the model's own snow.

The days after (and before) follow the model's change from today: new snow adds as it falls,
settling and melt shrink the pack in proportion (a model's 12 cm loss off 97 cm is not 12 cm off 30).
Each snow line names its source in small print ("SLF station Simplon Dorf (1470 m, 0.1 km away)",
abroad "AlpineMeteo station …", "SLF snow depth map of Mon 21 Dec (50–80 cm), carried on by the forecast"). Both are read with
the forecasts (`snowDue`: when older than 6 hours, on a new day, and hourly while the map is still the
day before's), kept apart from them (`conditions-snow:<uid>`: the map is ~1 MB parsed).

**Source notes.** Every factor of a tour's conditions names where its numbers come from, in small
print: MeteoSwiss's forecast via Open-Meteo (the days its model gives, else "weather models via
Open-Meteo"), the snow's station or map, the SLF bulletin for the avalanche danger, the tour itself
for its season and activity.

## Rules

Each factor has a severity: good, info, caution, bad. The day's verdict is the worst of them: any
bad → Poor, any caution → Mixed, else Good. Info never lowers it. "goal" in the table: for
paragliding and bike tours, precipitation and gusts are judged at the start, goal and end, a line
each naming its place ("Gusts up to 30 km/h at the end, 570 m"), and the sky at the worst of them;
the worst line decides (O-19). Values are judged as shown: whole °C, km/h and cm, tenths of a mm. Thresholds (in
`domain/conditions.ts`) were set with the expert panel review of #88 (round 1: mountain guide,
hiking and trail-running experts, paragliding coach, mountain-bike guide, skimo racer, skyrunner,
freerider, alpine climber) and the owner's decisions (2026-12-17):

| Factor | Where | Applies to | Caution | Bad |
| --- | --- | --- | --- | --- |
| Sky | goal | all | showers (WMO 80–82, 85–86) for climbing and mountaineering | thunderstorm (WMO 95, 96, 99); fog (45, 48) for paragliding |
| Precipitation | goal | all but skis and paragliding | ≥ 2 mm; on foot half that when the day stays ≤ 5 °C | ≥ 10 mm |
| Precipitation | start, goal and end | paragliding | ≥ 0.5 mm | ≥ 2 mm (round 17: any rain or snowfall grounds a flight) |
| Rain (the precipitation that isn't snow) | goal | ski activities | ≥ 2 mm | ≥ 10 mm |
| Snowfall (its water: 0.7 cm of snow per mm) | goal | ski activities | ≥ 10 mm, about 7 cm (owner, 2026-12-18, O-12) | never (O-4) |
| Gusts | goal | hiking, bike | ≥ 50 km/h | ≥ 70 km/h |
| Gusts | goal | skis, trail running, climbing, mountaineering (ridges) | ≥ 40 km/h | ≥ 60 km/h |
| Gusts | goal | paragliding | ≥ 15 km/h | ≥ 25 km/h |
| Snow depth | start, goal and end, the lowest deciding (O-8) | ski activities | < 30 cm | < 10 cm |
| Snow depth | goal | hiking, climbing, untyped | ≥ 5 cm | ≥ 20 cm |
| Snow depth | goal | trail running | ≥ 5 cm | ≥ 10 cm |
| Snow depth | goal | bike | ≥ 3 cm | ≥ 10 cm |
| Thaw (max at the warmest snow place) | start/end | ski activities | ≥ 5 °C | |
| New snow, day before + day | goal | ski activities | ≥ 30 cm (info from 10 cm) | never (owner, 2026-12-18) |
| Snowfall in wind (≥ 1 cm falling) | goal | ski activities | | gusts ≥ 40 km/h |
| New snow, day before + day | goal | hiking, running, bike | ≥ 2 cm | ≥ 10 cm |
| New snow, day before + day | goal | climbing | | ≥ 1 cm |
| New snow, day before + day | goal | mountaineering | ≥ 10 cm | ≥ 30 cm |
| Ice | goal | on foot, bike, climbing | min ≤ 0 °C on wet ground (≥ 1 mm that day or ≥ 2 mm the day before) | |
| Rain before | goal | bike | day before ≥ 10 mm; 3 days ≥ 40 mm | day before ≥ 30 mm; 3 days ≥ 80 mm |
| Heat (max) | warmest of start, goal and (bike) end | on foot, bike, climbing | ≥ 25 °C | ≥ 30 °C |
| Freezing level | goal | climbing, mountaineering | above the goal | |
| Avalanche danger | goal's region | avalanche terrain | 3 considerable | 4 high, 5 very high |
| Bulletin could not load | | avalanche terrain | always | |
| Season (the tour's saved seasons) | | undated tours | | day outside them |
| No activity saved | | | info: judged as a hike | |

- **Avalanche terrain:** ski touring, splitboarding, ski mountaineering and mountaineering always;
  any other tour once 30 cm of snow lie, piste skiing, snowboarding and bike tours included: "any
  sport performed in alpine terrain in winter that is happening on the snowpack (not flying), can
  trigger avalanches" (owner, 2026-12-19, O-20). Only paragliding alone is never judged by it. Level 2
  (moderate) is shown as info (owner, 2026-12-17: most tours happen at 2, and SLF's core zone text
  says where it applies). The engine never lowers a level for a place below the core zone.
- **Days the newest bulletin doesn't cover** (the days after it, and today once tomorrow's is out at
  17:00) take its rating, marked "from the bulletin for …", until a new one is out (owner,
  2026-12-17). The new-snow rule still lowers a day with a big snowfall.
- **A mixed tour** (ski tour + hike) takes the ski rules for snow; a tour without an activity counts
  as a hike. Several on-foot activities: the strictest snow rule wins (bike, then running).
- **Days:** every open tour is judged on every forecast day, whatever its date: a saved tour is a
  candidate any day. The detail opens on the day picked in the day
  view, else the planned day, else today.
- **Recommendations on a day:** good tours, then mixed, ranked by fewest cautions, then by the lower
  avalanche danger (from moderate up), then by name, at
  most five; poor never. The overview names the best tour's area, with the activities of the
  recommendations there; it follows the list's filters, so filtering "Trail running" answers "where
  can I run".
- **Danger level:** shown as SLF does, the level number in SLF's colour (1 green to 5 red, black
  text for contrast), the level's name, the core zone in SLF's words in full, region and problems
  in small print (FR-17).
- **Reports:** the SLF bulletin is linked where the avalanche danger concerns the tour, naming the
  region to look at: SLF has no link to a single region, and White Risk's app links cover tours
  only, not its bulletin (owner, 2026-12-18). SLF snow maps
  for every activity but flying, MeteoSwiss's local forecast for the tour's start (ski) or goal
  locality, named with the height MeteoSwiss forecasts it for: "Local forecast for Lütschental
  (712 m)" says it is the village's, not the summit's (owner, 2026-12-18, O-10). Of the postal
  localities within about 500 m, the one whose forecast height comes nearest the place's: the
  Niederhorn take-off lies on the border above the lake and gets Beatenberg (1097 m), not Merligen
  (581 m) (round 17, F-G5-local-forecast-village). The link shows a placeholder until the place is
  known, never a name that changes.

## Your own limits (owner, 2026-12-18)

Profile → Recommendations lists the activities; each opens its factors with "Mixed from" and
"Poor from" (a ski base: "under") in the rules' units, each on a slider in the colour of the status
it sets (amber mixed, red poor; grey at never), the value typed in as well: iOS asks in the
system's prompt on a number pad when the value is tapped (an empty field, the value now named
above it, "Never" a button of its own), Android types it in place over Material 3's slider (as
the pace's, O-16), the web has a field beside each slider (owner, 2026-12-18, O-13). A typed
value outside the slider's range changes nothing, and the web says under the field that it
wasn't saved and what fits ("Not saved: enter 5 to 60 km/h", rounds 17 and 18); an emptied field on Android and the web, or 0 for a ski
base, is never. A pilot sets gusts to the km/h (5–60) and precipitation to the half millimetre
(0.5–20); a flight's and a ride's gusts are headed "at start, goal and end". The
default is named beside a changed one, and "Restore defaults" resets without asking. Any end can be
"never": a freerider who sets new snow's mixed to never keeps a powder day good, and snowfall's
mixed at never keeps a snowy day good. Typed, never is an empty field, the word, or 0 wherever 0
lies outside the range (every limit but the thaw's degrees), as a ski base's 0 always was; the
hints say so (owner, 2026-12-21: "I was not able to say Never for certain limits that expected at
least 5"). Snowfall runs to 100 mm (a big dump), a hike's or ride's snow on the ground to 100 cm. Changing one end past the other moves the other along (mixed never comes after
poor). The thresholds the table above shows are the defaults; fixed rules (thunderstorm, fog for
flying, showers for climbing, ice, freezing level, season) stay as they are.

- **Stored** on the profile (`user_profile.recommendation_limits`, jsonb): per activity only the
  factors that differ from the defaults, so better defaults later still reach the rest. Synced to
  every device like the pace; offline it saves once back online. Anything the app can't read counts
  as unset. A change shows at once; a server that refuses it (one without the column: the preview on
  production before the migration was pushed, 2026-12-21) puts the value back and says "Your change
  wasn't saved" (`saveSetting`), never springing back without a word.
- **A tour of several activities** takes, per factor, the strictest value among the activities the
  factor is for (the lowest "from", the highest "under"): skis' snow by the ski activities, the
  trail's by the others, wind and precipitation by all of them; an untyped tour by hiking's.
- Code: `domain/limits.ts` (defaults, merging), `presentation/limits-text.ts` (ranges, steps,
  parsing a typed value), `presentation/limits-pages.tsx` (native),
  `presentation/web/limits-section.web.tsx` (web: one activity at a time, an empty field is never).
- How the engine works per activity, with the code behind each part: `docs/recommendation-engine.md`.

## Limits, on purpose

- No terrain: slope angle, aspect and the route between the places are not used (the core zone
  text names the aspects and heights for the user to compare).
- 7 days: further out, models disagree too much for a verdict.
- MeteoSwiss's page name for a locality is guessed from swisstopo's name; the native apps check the
  page and fall back to MeteoSwiss's weather page, the web opens the guess (no cross-origin check).

## Legal

The terms of use (2026-12-17) say that recommendations are automatic estimates, not advice, and no
guarantee of a safe or successful tour; the privacy policy names Open-Meteo, the SLF and the
swisstopo lookup and what they see. Every verdict carries the disclaimer. Changing what the engine
sends or to whom changes the privacy policy, `docs/publishing.md` and the store forms in the same
pull request.
