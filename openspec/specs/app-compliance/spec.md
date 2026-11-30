# app-compliance Specification

## Purpose

What the store builds declare for Apple's and Google's checks (privacy manifest, encryption,
usage strings, target API, permissions) and the accessibility every screen keeps.

## Requirements

### Requirement: The build declares what the stores check
The iOS build SHALL ship a privacy manifest declaring no tracking, the data the app collects (linked to the user, for app functionality only) and the reasons for every required-reason API; SHALL declare no non-exempt encryption; and SHALL carry photo, camera, contacts and location (while in use) usage strings in English and German (contacts: App Store Connect requires it although the system picker never asks). The user's position is not collected (it stays on the device, `user-location`), so the manifest SHALL NOT declare it. The Android build SHALL target API 36 or higher, SHALL not request Contacts, background location or microphone permissions, SHALL request coarse and fine location only when the user asks for their position on the map, and SHALL declare the apps it opens.

#### Scenario: App Store upload
- **WHEN** the owner uploads a production build
- **THEN** App Store Connect reports no missing privacy manifest reason or encryption question

#### Scenario: German usage string
- **WHEN** a German-language iPhone asks for photo library access
- **THEN** the prompt explains in German that photos become tour attachments

#### Scenario: German location prompt
- **WHEN** a German-language iPhone asks for location access after the user pressed "My location"
- **THEN** the prompt explains in German that the position shows on the map and stays on the phone

#### Scenario: Android permissions
- **WHEN** the release check compares the Android build's permissions with the reviewed list
- **THEN** coarse and fine location are on it, and background location is not

### Requirement: Accessible on every surface
Every control SHALL have an accessible label; text SHALL grow with the system text size up to the largest accessibility size in both locales without clipping or losing actions; custom views SHALL follow Reduce Motion, Reduce Transparency and Bold Text.

#### Scenario: Largest text in German
- **WHEN** the system text size is the largest accessibility size and the app is in German
- **THEN** every screen of the core flow shows all text and actions, scrolling where needed
