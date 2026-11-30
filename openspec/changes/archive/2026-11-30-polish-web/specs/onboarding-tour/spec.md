## ADDED Requirements

### Requirement: The web's guided tour follows the navigation

On the web the guided tour SHALL keep its steps, copy and saved progress, and SHALL point at the
controls where they now are: the places in the navigation bar or rail, the map button and its sheet
for map layers and offline maps, and Profile's rows for the inbox, notifications, calendar sync and
phone verification. Each step SHALL open the place or sheet it explains before spotlighting it.

#### Scenario: Offline maps step

- **WHEN** the guided tour reaches offline maps
- **THEN** the map sheet is open and its offline maps row is spotlighted

#### Scenario: Inbox step

- **WHEN** the guided tour reaches the inbox
- **THEN** Profile is the selected place and its inbox row is spotlighted
