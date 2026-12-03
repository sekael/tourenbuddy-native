# Spec Delta

## ADDED Requirements

### Requirement: The Seasons view lists the current season's tours first
The Seasons view SHALL order its tours by how soon their seasons come round: first the tours
tagged with the current season, then those whose nearest tagged season is the next one, and so on
around the year, wrapping from autumn to winter. A tour tagged with several seasons SHALL sort by
the one nearest to now. Tours without seasons SHALL come last. Tours equally near SHALL be ordered
by name. The season axis SHALL keep its fixed order, Winter to Autumn.

#### Scenario: Summer
- **WHEN** it is July and the user has tours tagged winter, summer, spring and autumn, one each
- **THEN** the Seasons view lists the summer tour, then the autumn, winter and spring tours

#### Scenario: Several seasons
- **WHEN** it is December and a tour is tagged autumn and winter
- **THEN** it is listed with the winter tours, at the top

#### Scenario: Wrapping into the next year
- **WHEN** it is October and the user has a spring tour and a winter tour
- **THEN** the winter tour is listed before the spring tour

#### Scenario: No seasons
- **WHEN** a tour has no seasons tagged
- **THEN** it is listed after every tour that has seasons
