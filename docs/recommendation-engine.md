# How the recommendation engine works

A walk through the engine behind "Where to go today and tomorrow" (#88), for people who want to
understand or change a verdict: what it looks at, how it judges each activity, and where each part
lives in the code. The architecture, the data sources' terms and the decisions behind them are in
`docs/recommendations.md`; this page follows one tour from its places to the dot in My Tours.

All paths are under `src/features/conditions/` unless they say otherwise.

## The pipeline in one picture

```text
the user's open tours ──► places per tour ──► Open-Meteo forecast per place ─┐
                          (goal, start, end)   (MeteoSwiss ICON-CH first)    │
                                                                             ├─► assessDay(tour, day)
the goal's SLF region ◄── bundled outlines ◄── SLF avalanche bulletin ───────┘     │
                                                                                   ▼
                                     factors (sky, wind, snow, avalanche, …), each good / info /
                                     caution / bad, judged against the user's limits
                                                                                   │
                                     verdict = the worst factor: good · mixed · poor
                                     score   = 0–100 within the verdict's range (O-21)
                                                                                   │
           ┌─────────────────────────────┬─────────────────────────────┬──────────┘
           ▼                             ▼                             ▼
   My Tours: every tour's dot    Recommendations: up to five     Tour detail: every
   (its planned day, else today) good/mixed tours per day        factor in words, with links
```

Everything runs on the device: the app asks Open-Meteo and the SLF directly, nothing goes through
our servers (`docs/recommendations.md`, "Where it runs").

## Where the code lives

| Part | File |
| --- | --- |
| The rules: places, factors, verdict, ranking | `domain/conditions.ts` |
| The score: nearness, weights, ranges | `domain/score.ts` |
| The thresholds, the user's own, merging | `domain/limits.ts` |
| Forecasts (Open-Meteo, MeteoSwiss's model first) | `data/forecast-service.ts` |
| Avalanche bulletin (SLF) | `data/bulletin-service.ts` |
| SLF regions (bundled outlines) | `data/regions.ts`, `data/slf-regions.json` |
| Report links, the local forecast's place and height | `data/report-links.ts`, `data/meteoswiss-heights.json` |
| Reading the user's stored limits | `data/limits-schema.ts` |
| Fetching, caching, refreshing | `presentation/stores/conditions-store.ts` |
| Every tour's conditions and status for the screens | `presentation/use-recommendations.ts` |
| Words for each factor, the reason line, the overview | `presentation/factor-text.ts` |
| Screens (native) | `presentation/conditions-section.tsx`, `presentation/recommendations-page.tsx`, `presentation/limits-pages.tsx`, `presentation/scoring-help-page.tsx` |
| Screens (web) | `presentation/web/conditions.web.tsx`, `presentation/web/limits-section.web.tsx`, `presentation/web/scoring-help.web.tsx` |
| The help page's words (Profile → Help) | `presentation/scoring-help-text.ts` |
| Status colours | `src/core/theme/tokens.ts` (`statusGood/Mixed/Poor`), `src/core/web/theme/tokens.css` |
| Tests | `test/features/conditions/` |

## Step 1: where a tour needs the weather

A tour is judged where it matters: always at its goal, at the goal's height; at its start when it
has one (the valley it sets off from: snow for skis, heat for boots); and at its end, when that is
in yet another place, for a ski tour because snow differs from valley to valley, for a flight or a
bike tour because it lands or finishes in other weather (owner, 2026-12-19, O-19).

```ts
// domain/conditions.ts
export function forecastPlaces(tour: Tour): ForecastPlace[] {
  const places: ForecastPlace[] = [
    { role: 'goal', lat: tour.goal.lat, lng: tour.goal.lng, elevation: tour.elevation },
  ];
  const { startPoint: start, endPoint: end } = tour;
  if (start && (skis(tour) || !isSameGoal(start, tour.goal)))
    places.push({ role: 'start', ...start, elevation: tour.startPointElevation ?? null });
  if ((skis(tour) || crosses(tour)) && end && !(start && isSameGoal(start, end)) && !isSameGoal(end, tour.goal))
    places.push({ role: 'end', ...end, elevation: tour.endPointElevation ?? null });
  return places;
}
```

Each place goes out to about 10 m (`pointKey` in `data/forecast-service.ts`), so the model
answers for the tour's own grid cell; rounded to 1 km, a summit could land in the neighbouring cell.
The forecast is asked for at the place's own height, so the temperatures fit the height.

## Step 2: the data

### The forecast

One request covers up to 50 places: 7 days ahead and the 3 days before (the rain and snow before a
day count). Each day comes from the most reliable model that has it whole: MeteoSwiss's ICON-CH1/CH2
for about 5 days, then Open-Meteo's `best_match` for the rest.

```ts
// data/forecast-service.ts
const MODELS = ['meteoswiss_icon_seamless', 'best_match'] as const;
…
const source = SOURCES.find((s) => NEEDED.every((name) => at(daily, name, s, i) != null));
```

`best_match` on its own stitches models whose snowpacks disagree (one place read 15, 0, then 76 cm
in a week: finding HE-8), so past MeteoSwiss's reach the snow depth carries on from MeteoSwiss's
last day plus the new snow, rather than jumping to another model's snowpack:

```ts
const snowDepth =
  carried && carried.source !== source ? carried.cm + Math.round(snowfall) : ownDepth;
```

Per day the engine gets: the weather code, min and max temperature, precipitation (mm), snowfall
(cm), the strongest gusts and mean wind with its direction, and at noon the snow depth and the
freezing level (`DayWeather` in `domain/conditions.ts`). Each value comes as precisely as the app
shows it: whole °C, km/h and cm, tenths of a mm (`toForecast`). So a day is judged on the number the
user reads: gusts of 24.6 km/h read "25" and count as 25 against a limit of 25 (round 11,
F-G14-gust-25-shown-mixed). Gusts are never below the mean wind: where a model's two daily maxima
say so (ICON-CH at the Simplon on 22 December 2026: wind 11, gusts 10 km/h), the wind counts as the
gusts too.

### Snow on the ground: measured or mapped first

The model's snow depth is its 1 km cell's, with nothing measured in it (97 cm in Simplon Dorf where
the village station read 30, 21 December 2026). Before a tour is judged, each place's forecast is
anchored (`domain/snow.ts`, in `useTourConditions`): today's depth comes from a station within 3 km
and 200 m of height (SLF's manual stations in Switzerland, AlpineMeteo's abroad; SLF's IMIS stations
left out), else from SLF's snow depth map's
class where the map covers the place, and the other days follow the model's change from there (new
snow adds, settling and melt shrink in proportion):

```ts
const cm = m >= base ? target + (m - base) : (target * m) / base;
```

In a map class the model's depth is kept if it lies inside, else pulled to the class's nearest end.
Under the map's first class (5 cm) the ground counts as bare, 0 cm, as White Risk draws it (round 6:
the model's 26 cm had read 4 cm at Ärnergale's start, beside a 0 cm in the same class at Küblis).

The factor keeps its source (`snowCover.source`), which its small print names
(`docs/recommendations.md`, "Snow depth").

### The avalanche bulletin and the region

`data/bulletin-service.ts` reads SLF's bulletin as GeoJSON: per warning region the danger level,
its subdivision (3−, 3=, 3+), the avalanche problems and the core zone in SLF's words. The goal's
region comes from the bundled outlines (`regionAt`); the area shown in the overview is SLF's own
grouping one level up (`CH-4232` Südliches Simplon Gebiet → `CH-423` Simplon).

The bulletin is published at 17:00 for the next day and updated at 08:00. A day it doesn't cover
yet takes the newest bulletin's rating, marked "from the bulletin for …"; a bulletin whose day has
passed (summer, last season) counts as none.

### Refresh

`presentation/stores/conditions-store.ts` keeps the data per account on the device. Forecasts older
than 6 hours are fetched again when the app comes to the front (`STALE_MS`), the bulletin as soon
as SLF has published since (`bulletinDue`: its own next update, else 08:00 and 17:00). Offline,
the stored data shows, marked as not current once it is older than those 6 hours (a failed load of
another place, such as a friend's tour, leaves fresh data unmarked).

## Step 3: judging one tour on one day

`assessDay` in `domain/conditions.ts` turns a day's weather at the tour's places into **factors**.
Each factor has a severity:

| Severity | Means | Colour of its icon |
| --- | --- | --- |
| good | fine for this activity | green |
| info | worth saying, no reason against the day | green |
| caution | not ideal: the day turns **mixed** | amber |
| bad | unsuited: the day turns **poor** | red |

The day's verdict is simply the worst factor: any bad → poor, any caution → mixed, else good.

```ts
const worst = Math.max(...factors.map((f) => SEVERITY_RANK[f.severity]));
const verdict = VERDICTS[worst]!;
return { day: goal.day, verdict, score: dayScore(verdict, near, tour.tourTypes), factors };
```

The verdict has no points and no weights: every verdict can name the factor behind it, and the
list row and the detail say it in words (`presentation/factor-text.ts`; a flight's precipitation
speaks of flying, "Too wet for flying", not of wet paths). The score (below) only
orders tours within a verdict and says how close the day comes to the limits.

### The score

The owner asked whether a weighted sum of all factors should replace the worst factor (2026-12-19).
The expert panel and a look at existing methods (Skitourenguru, Munter's reduction method, Stop or
Go, Avaluator, flyability indices; `.review/scoring/` in the run's evidence) answered:
- a sum lets good factors pay for one that rules the day out, such as level 4, a green ski start or
  a thunderstorm;
- the established tools gate first and weigh only within what passes.

So the verdict stays the gate, and the score, out of 100, orders within it (owner's decision B,
O-21). It is shown as a ring in the verdict's colour, filled to the score with the number inside
(O-22: "The point badge X/100 looks ugly"). iOS uses the system's circular gauge
(`Gauge`, `gaugeStyle('circularCapacity')`, `list.ios.tsx`); Android and the web draw the same ring
as SVG (`ScoreRing` in `list.tsx` and `conditions.web.tsx`).

- **Nearness**: how close each factor comes to its limit, from 0 to 2. It is 0 up to half the
  "mixed" value (a temperature: up to 5 °C under it), 1 at "mixed" and 2 at "poor". A ski base runs
  the other way: 0 from one and a half times its "mixed under" depth. It is not a share of the
  limit: 30 of 40 km/h is 0.5, and 20 km/h is nothing (the panel: a breeze is no part of a problem).
  Fixed rules count by their severity: a caution 1, a bad 2.

  ```ts
  // domain/score.ts
  export function nearness(value, { caution, bad }, scale = 'amount'): number {
    const first = caution ?? bad;
    const from = scale === 'amount' ? first / 2 : first - 5;
    …
  }
  ```

- **Weights** per activity, out of 100, from the panel's answers (`WEIGHTS`): ski activities
  avalanche 30, snow depth, gusts and new snow 15 each, thaw and precipitation 10, sky 5;
  paragliding gusts 65, precipitation 20, sky 15; and so on. A tour of several activities takes the
  higher weight of each factor, scaled back to 100 (`weightsOf`).
- **Points**: each factor's weight × its nearness, between the limits evenly, past "poor" no more.
  The ranges are good 67–100, mixed 34–66 and poor 0–33 (`SCORE_BANDS`), so the number never
  contradicts the colour. A day falls through its range in proportion to the way to the next colour
  (`SCORE_SPAN`):
  - a good day towards 100 points, every factor at "mixed";
  - a mixed or poor day towards 200, every factor at "poor".

  So no single heavy factor pins every day to the bottom (round 11, F-G14-score-zero-flat: a
  flight's gusts weigh 65, and at a span of 50 every mixed flight read 34 and every poor one 0).

  ```ts
  return Math.round(high - (high - low) * Math.min(1, points / SCORE_SPAN[verdict]));
  ```

  Worked examples:
  - A ski tour with gusts of 30 km/h (mixed from 40) and nothing else near a limit: 0.5 × 15 = 7.5
    points, 100 − 33 × 7.5 / 100 ≈ 98.
  - A bike tour with 6 mm of rain (mixed from 2, poor from 10): 1.5 × 15 = 22.5 points,
    66 − 32 × 22.5 / 200 ≈ 62.

`assessDay` gathers each factor's nearness as it judges it (`bump`), also where no factor is shown:
3 °C under the thaw limit costs points without a line. For a flight or a ride, each factor's
nearness is that of its nearest place.

Profile → Help → "How recommendations work" (`presentation/scoring-help-*`) explains the approach,
not the arithmetic. Users needn't be able to compute a score by hand, "as long as the general
approach is well described" (owner, 2026-12-19, after round 12). It covers the colour from the worst
factor, the score falling as factors near their limits by their weight, the three ranges, one plain
example and the weights per activity.

Known and accepted: past "poor", a factor costs no more, so two red days with gusts of 25 and 55
km/h can score alike (round 12, F-G14-score-zero-flat; owner's option A). Red tours are never
recommended, so their order matters little.

### Limits: most numbers are the user's to change

Most factors compare a number with a **limit**: from `caution` the day is mixed, from `bad` poor;
for a ski base the other way round (under 30 cm mixed, under 10 cm poor). Either end can be
`null`, "never".

```ts
// domain/conditions.ts
const tiered = (value: number, { caution, bad }: Limit): Severity =>
  bad != null && value >= bad ? 'bad' : caution != null && value >= caution ? 'caution' : 'good';
const under = (value: number, { caution, bad }: Limit): Severity =>
  bad != null && value < bad ? 'bad' : caution != null && value < caution ? 'caution' : 'good';
```

The defaults per activity are in `DEFAULT_LIMITS` (`domain/limits.ts`), set with the expert panel
and the owner. The user can change them in Profile → Recommendations; their own values replace a
default factor by factor (below, "The user's own limits"). A tour with several activities takes,
per factor, the strictest value among the activities the factor is for (`strictest`).

Some rules are fixed, not limits: a thunderstorm, fog for flying, showers for climbing and
mountaineering, ice on wet ground, the freezing level above a climb, and the tour's seasons.

### The activity groups

The rules know each activity by the group it belongs to:

```ts
// domain/conditions.ts
const SNOW_ACTIVITIES = new Set<TourType>(['skiing', 'snowboarding', 'skitour', 'splitboarding', 'ski-mountaineering']);
const DRY_ACTIVITIES = new Set<TourType>(['hiking', 'trailrunning', 'mountain-biking', 'climbing']);
const AVALANCHE_TERRAIN = new Set<TourType>(['skitour', 'splitboarding', 'ski-mountaineering', 'mountaineering']);
const RIDGE_ACTIVITIES = new Set<TourType>([...SNOW_ACTIVITIES, 'trailrunning', 'climbing', 'mountaineering']);
```

(shortened to one line each here). A tour without an activity is judged as a hike, and says so.

## The factors, activity by activity

The defaults below are those of `DEFAULT_LIMITS` in `domain/limits.ts`; "mixed / poor" gives the
two ends. Everything happens at the goal unless it says otherwise.

A flight or a bike tour crosses valleys, so its weather is judged at each of its places (start,
goal and end), each named in its line (owner, 2026-12-19, O-19):
- **Precipitation and gusts** get a line per place ("Gusts up to 30 km/h at the end, 570 m"), like
  a ski tour's snow depth. A milder landing shows too, so the user sees it was looked at (round 11:
  F-G14-landing-weather-hidden, F-G15-bike-end-weather-missing).
- **The sky** is shown once, at the worst place, then at the one nearest to its limit; when they are
  equal, the goal's.

The worst line decides the verdict, as everywhere. A round trip finishes at its start, which counts
as well.

```ts
// domain/conditions.ts, assessDay
const airAt = (perPlace ? (['start', 'goal', 'end'] as const) : (['goal'] as const)).flatMap(…);
const factors: Factor[] = airKeys.flatMap((key, i) => {
  const items = airAt.map((place) => place[i]!);
  if (perPlace && key !== 'sky') return items.map(([f]) => f);
  …  // the sky: the worst place
});
```

### Every activity

- **Sky.** A thunderstorm (WMO 95, 96, 99) is poor for everyone. Clear or partly cloudy is good;
  anything else is said (info), with the freezing level.
- **Season.** An undated tour saved for certain seasons is poor on a day outside them; a dated tour
  follows its date.

### Ski activities: piste skiing, snowboarding, ski touring, splitboarding, ski mountaineering

| Factor | Where | Mixed / poor (default) |
| --- | --- | --- |
| Wind, gusts | goal | 40 / 60 km/h |
| Rain (the precipitation that isn't snow) | goal | 2 / 10 mm |
| Snowfall (the water in the snow) | goal | 10 mm (about 7 cm) / never |
| Snow depth | start, goal and end, each | under 30 / under 10 cm |
| Thaw | the warmest of those places | from 5 °C (mixed only) |
| New snow, the day before and the day | goal | 30 cm / never; said from 10 cm |
| Snowfall in wind | goal | poor from 40 km/h gusts while ≥ 1 cm falls |
| Avalanche danger | goal's SLF region | level 3 / 4; touring always, piste skiing and snowboarding once 30 cm lie (O-20) |

**Rain and snowfall are judged apart** (owner, 2026-12-18, O-4 and O-12): you can tour and ski in
snowfall, so on its own it makes a day mixed at most, and stays good up to 10 mm; rain soaks skins
and snow. Open-Meteo counts 0.7 cm of snow per mm of water, so the snow's share of the day's
precipitation is:

```ts
// domain/conditions.ts, assessDay
const snowMm = needsSnow ? Math.min(goal.precipitation, goal.snowfall / SNOW_CM_PER_MM) : 0;
const byRain: Severity = needsSnow
  ? tiered(goal.precipitation - snowMm, rain)
  : /* on foot, below */;
const bySnow: Severity = needsSnow ? tiered(snowMm, limit('snowfall', skiTypes)) : 'good';
```

The precipitation factor takes the worse of the two, and remembers which one it was (`snowy`), so
the detail says "Snowfall: less sight, not ideal" or "Some precipitation".

**Snow underfoot is judged at every place of the tour**: start, goal and end, each in its own
valley; the lowest decides, since the verdict is the worst factor (O-8). A one-way tour without an
end ends at its goal; a round trip starts and ends at one place.

```ts
function snowRoles(tour: Tour, places: readonly ForecastPlace[]): PlaceRole[] {
  if (!skis(tour)) return ['goal'];
  return (['start', 'goal', 'end'] as const).filter((role) => places.some((p) => p.role === role));
}
```

**New snow** (the day and the day before) is powder and the classic avalanche trigger the bulletin
lags a day behind: said from 10 cm, mixed from 30 cm, never poor by default. Set its mixed end to
"never" and a powder day stays good. **Snowfall in strong wind** is different: no sight, fresh wind
slab, biting cold, so it makes the day poor.

**Piste skiing and snowboarding** follow the same snow and weather rules, and the bulletin counts
for them once 30 cm of snow lie, as for every sport on the snowpack (O-20, below).

### Hiking

| Factor | Where | Mixed / poor (default) |
| --- | --- | --- |
| Wind, gusts | goal | 50 / 70 km/h |
| Precipitation | goal | 2 / 10 mm; on a day that stays at or below 5 °C mixed from 1 mm (cold rain) |
| Snow on the ground | goal | 5 / 20 cm |
| New snow, the day before and the day | goal | 2 / 10 cm |
| Ice | goal | mixed when it freezes on wet ground (≥ 1 mm that day or ≥ 2 mm the day before) |
| Heat | the warmer of start and goal | 25 / 30 °C |
| Avalanche danger | goal's region | level 3 / 4, once 30 cm of snow lie at the goal |

### Trail running

As hiking, with the ridge limits for wind and less tolerance for snow: gusts 40 / 60 km/h, snow on
the ground 5 / 10 cm.

### Mountain biking

| Factor | Where | Mixed / poor (default) |
| --- | --- | --- |
| Wind, gusts | goal | 50 / 70 km/h |
| Precipitation | goal | 2 / 10 mm (cold rain from 1 mm) |
| Snow on the ground | goal | 3 / 10 cm |
| New snow | goal | 2 / 10 cm |
| Rain the day before | goal | 10 / 30 mm |
| Rain over the 3 days before | goal | 40 / 80 mm |
| Ice, heat | as hiking (heat at the warmest of start, goal and end) | 25 / 30 °C |
| Avalanche danger | goal's region | level 3 / 4, once 30 cm of snow lie (O-20) |

Precipitation and gusts at start, goal and end, a line each; the sky at the worst of them (above).
Strong gusts read in riding words ("Stormy: dangerous on the bike, above all on exposed trails"). Of
the two rain rules the worse one is shown:

```ts
const one = tiered(dayBefore, limit('rainDayBefore', ['mountain-biking']));
const three =
  before.length >= 3 ? tiered(threeDays, limit('rainThreeDays', ['mountain-biking'])) : 'good';
```

### Climbing

Hiking's rules with ridge wind (40 / 60 km/h) and two of its own: **any new snow is poor** (rock
wants none at all: new snow never / 1 cm), and **showers** (WMO 80–82, 85–86) make the day mixed.
A freezing level above the goal is said as a caution (wet rock, rockfall). Once 30 cm of snow
lie, the bulletin counts as for a hike.

### Mountaineering

| Factor | Where | Mixed / poor (default) |
| --- | --- | --- |
| Wind, gusts | goal | 40 / 60 km/h |
| Precipitation | goal | 2 / 10 mm |
| New snow | goal | 10 / 30 cm |
| Showers | goal | mixed (fixed) |
| Freezing level above the goal | goal | mixed (fixed) |
| Avalanche danger | goal's region | level 3 / 4, always |

Snow on the ground doesn't count: crampons go where boots can't.

### Paragliding

Only the air counts, at take-off (the goal), the start and the landing (the end), precipitation
and gusts a line per place, the worst deciding: gusts 15 / 25 km/h, precipitation 0.5 / 2 mm (any
rain or snowfall grounds a flight: paragliding coach, round 17), and **fog** (WMO 45, 48) is poor
(no sight).
No snow rules, no bulletin: a pilot isn't on the snowpack (unless the tour is also a hike up).

### A tour with several activities

Each factor goes by the strictest of the activities it is for: the snow of skis by the ski
activities, the trail's by the others, wind and precipitation by all of them. A ski tour that is
also a hike takes the ski rules for snow.

```ts
// domain/limits.ts
export function strictest(types, key, overrides): Limit {
  // the lowest "from" value, the highest "under" value; null where all say never
}
```

### The avalanche danger

The bulletin concerns a tour when it is in avalanche terrain: ski touring, splitboarding, ski
mountaineering and mountaineering always, every other sport on the snowpack once 30 cm of snow lie,
pistes and bike trails included; only flying never (owner, 2026-12-19, O-20: "any sport performed
in alpine terrain in winter that is happening on the snowpack (not flying), can trigger
avalanches").

```ts
export function inAvalancheTerrain(tour: Tour, snowCm: number): boolean {
  const types = tour.tourTypes;
  if (types.some((type) => AVALANCHE_TERRAIN.has(type))) return true;
  const onSnowpack = types.length === 0 || types.some((type) => type !== 'paragliding');
  return snowCm >= AVALANCHE_SNOW_CM && onSnowpack;
}
```

For skis the snow at any of the tour's places counts, for the others the goal's. There, the goal
region's level is judged against the activity's limit (3 mixed, 4 poor by default).
Level 2 (moderate) is said but leaves the day good: most tours happen at 2, and SLF's core zone
text says where it applies. A bulletin that could not be loaded is a caution; a place SLF doesn't
rate is said (info). The engine never lowers SLF's level for a place below the core zone: the core
zone text is shown in full for the user to compare (`avalancheFactor`).

## Step 4: from verdicts to recommendations

`tourConditions` judges every open tour on every forecast day from today, wherever its planned
date lies: a saved tour is a candidate on any day. From those:

- **The dot in My Tours** is the verdict on the tour's planned day when that lies in the forecast,
  else today (`statusDay`).
- **The recommendations for a day** are the good tours, then the mixed ones, the highest score
  first, at most five; poor tours are never recommended. A day with none shows no list, only that
  conditions don't suit outdoor activities. Each row shows its score.

```ts
// domain/conditions.ts, recommendedOnDay
.sort(
  (a, b) =>
    verdictRank(a.assessment.verdict) - verdictRank(b.assessment.verdict) ||
    b.assessment.score - a.assessment.score ||
    dangerOf(a.assessment) - dangerOf(b.assessment) ||
    (a.tour.name ?? '').localeCompare(b.tour.name ?? ''),
)
.slice(0, limit);
```

  Within a verdict, the higher score comes first (O-21; it replaced "fewer cautions"), then on a tie
  the lower avalanche danger (from moderate up), then the name.
- **The overview** ("Where to go today and tomorrow") names the area of each day's best
  recommendation, how many of the day's recommendations lie there and for which activities
  (`overviewRow` in `presentation/factor-text.ts`). It follows My Tours' search and filters:
  filtering "Trail running" answers "where can I run".

Only the user's own tours are recommended (O-17). A friend's tour carries its dot under Friends
and shows its conditions on its own page (owner, 2026-12-19, O-18), but is not recommended.

## Step 5: what the user sees

- **Words:** `factorLines` (`presentation/factor-text.ts`) turns each factor into a title and a
  hint ("Wind 48 km/h from SE, gusts up to 94 km/h · Stormy on ridges and summits"). A
  recommendation's row has none of it, only region, activity and score (`whereLine`).
- **Colours:** the score's ring, the status dots and each factor's icon use the status colours
  (`verdictColor` and `severityColor` in `presentation/conditions-section.tsx`): dark green, bright
  amber and red, apart in lightness as well as hue so mixed never reads as poor (O-6). The danger
  level keeps SLF's own colours.
- **Reports:** MeteoSwiss's local forecast, named as MeteoSwiss names the place ("Local forecast
  for Lütschental (712 m)": the postal locality from swisstopo, its height from MeteoSwiss's list
  of forecast places, bundled by `scripts/meteoswiss-heights.mjs`), the SLF bulletin naming the
  region, SLF's snow maps and Open-Meteo. The place is a ski tour's start, else the goal (a
  flight's take-off); of the localities within about 500 m, the one forecast nearest its height
  (`localityAt` in `data/report-links.ts`, `presentation/use-locality.ts`).
- **Disclaimer:** every verdict carries it: an automatic estimate from forecasts, no advice, no
  guarantee of a safe or successful tour.

## The user's own limits

Profile → Recommendations → an activity shows each factor it is judged by, with "Mixed from" and
"Poor from" (a ski base: "under"), each on a slider in the colour of the status it sets, its far
end "never"; a tap on the value types it in (iOS asks in the system's prompt, with "Never" as a
button of its own; Android, on Material 3's slider, types in place; the web has a field, emptied
for never). A typed value is a whole number (to the slider's step below 1: a pilot's 0.5 mm); one
outside the slider's range, or not a number, changes nothing, and the web says under the field
that it wasn't saved and what fits (`rejectedHint`, rounds 17 and 18). A pilot's sliders are finer: gusts 5–60 km/h by 1, precipitation 0.5–20 mm by
0.5 (`specOf`); the others' gusts run 5–150 km/h by 5.

```ts
// presentation/limits-text.ts
export function parseLimit(spec, under, text): number | null | undefined {
  const trimmed = text.trim().replace(',', '.').replace('−', '-');
  if (trimmed === '') return null;
  if (!/^-?\d+(\.\d*)?$/.test(trimmed)) return undefined;
  const grain = Math.min(spec.step, 1);
  const value = Math.round(Number(trimmed) / grain) * grain;
  if (under && value <= 0) return null;
  return value < spec.min || value > spec.max ? undefined : value;
}
```

Moving one end past the other moves the other along, so mixed never comes after poor (`withEnd` in
`domain/limits.ts`). Only the values that differ from the defaults are stored, on the profile
(`user_profile.recommendation_limits`), so later, better defaults still reach everything the user
never changed; they sync to every device like the pace (`presentation/use-limits.ts`). Anything the
app can't read counts as unset (`data/limits-schema.ts`).

## Changing a rule

1. Change the default in `domain/limits.ts`, or the rule in `assessDay` (`domain/conditions.ts`).
2. A new limit: add its key to `LIMIT_KEYS`, its range and unit to `specOf`
   (`presentation/limits-text.ts`) and its title and hint to the catalogs
   (`conditions.limits.factor.*`, `conditions.limits.hint.*`).
3. A new factor: its type in `Factor`, its words in `factorLines`, both catalogs.
4. Its weight per activity in `WEIGHTS` (`domain/score.ts`, each activity summing to 100), its
   nearness in `assessDay` (`bump`), its name in `conditions.score.help.factor.*`.
5. Test the edge in `test/features/conditions/domain/conditions.test.ts` (each rule has a test at
   its threshold), the score in `score.test.ts`.
6. Update the rules table in `docs/recommendations.md` and this page.
