# Spec Delta

## ADDED Requirements

### Requirement: A large track loads without freezing the app
Reading a tour's GPX file SHALL take time in proportion to its size and SHALL NOT block the app
noticeably: a recorded track of up to the 5 MB limit (tens of thousands of points, each with a time
and device extensions) SHALL be parsed in well under a second on a current iPhone, and the app
SHALL stay responsive while the file downloads and its numbers and profile are worked out. The
parse SHALL read each track segment's and route's points with their longitude, latitude and height
(when the point has one), in file order, and SHALL refuse a file that is not well-formed GPX or
holds no line of at least two points.

#### Scenario: A watch recording opened for the first time
- **WHEN** the user opens a tour whose ~5 MB GPX recording was not made in the app and has not
  been viewed since launch
- **THEN** the track is drawn on the map and its numbers and profile show within about a second
  of the download finishing, and the sheet, the map and the tabs respond throughout

#### Scenario: The same track after a relaunch
- **WHEN** the user relaunches the app and opens that tour again
- **THEN** the track comes from the device's copy and shows at once, without a long spinner

#### Scenario: Heights as the file has them
- **WHEN** a track has a height on some points and none on others
- **THEN** each point keeps exactly the height the file gives it, and the route numbers treat the
  track as one without complete heights, as before

#### Scenario: A long recording without heights
- **WHEN** the user opens a tour whose long recording (more than 5000 points) has no heights
- **THEN** its numbers and profile come from the terrain's heights, as for a short one

#### Scenario: A broken file
- **WHEN** a GPX file is cut off mid-way or is not GPX at all
- **THEN** it is refused as not a valid GPX, as before
