# Parity review: the native iOS app against the TourenBuddy PWA

## Context

The native iOS app is about to replace the TourenBuddy PWA, the web app you have used every week for
about two years. Every feature the PWA has must be in the native app and work. Where the native app
differs, it must be because iOS does it better (fewer taps, a system control you already know), never
because something was left out. Reference screenshots of the PWA and its tap counts per journey are in
`.review/reference/` (`taps.md` lists them): use them to compare, side by side.

## Acceptance criteria

1. **Arrive and find my way.** I sign in and land on the map. The tabs are Karte · Kalender · Kontakte ·
   Profil. From Profil I reach my profile, the inbox, notifications, calendar sync, language, pace,
   feedback and sign-out, each where a long-time user would look for it.
2. **Plan a tour.** From the map I create a tour (type, grade, date, start and end by tapping the map or
   searching, the route along the trails, partners, visibility). It shows on the map and in the calendar
   right away. It takes no more taps than in the PWA (see `taps.md`).
3. **Work with my tours.** I find a tour (list with Mine and Friends, search, filters, map markers and
   clusters), open it, edit it, add a photo and a GPX track, share it, mark it done and delete it. Each
   takes no more taps than in the PWA.
4. **Friends and contacts.** I add a contact, link them to their account and send a friend request to
   `qa.buddy`. As `qa.buddy` I accept it. As `qa.reviewer` I see my friend's tours, reach them by
   call, message or email from the contact, and block and unblock them.
5. **Explore the map.** Base maps and overlays (hiking, ski) with their legend, an offline region
   download, ski route and trail lookup by tap, and every map gesture (pan, fling, pinch, rotate, tilt,
   double-tap, two-finger tap) feel as good as or better than the PWA.

## Quality bar (applies to every criterion)

- **Slim.** Count your taps for every journey and write them next to the PWA's count. An extra tap,
  screen, confirmation or required field that the PWA didn't need is a finding, unless it is listed
  under deliberate differences.
- **AI-native feel.** The app anticipates instead of asking: sensible defaults and prefilled values (date,
  tour type, pace, names and elevations looked up for me), search where I would type, suggestions that
  appear when they help, and no step I have to do that the app could have done. This is a feel, not a
  feature: a chat box or an "AI" button is not the goal and must not add taps.
- **Still TourenBuddy.** Icons, tour-type symbols, map markers, colours and tab names are recognisably
  the ones from the PWA (compare with `.review/reference/`), even where iOS system components (tab bar,
  sheets, glass buttons, menus) replace the PWA's own. A long-time user must never wonder whether this
  is the same app. A changed icon metaphor or a renamed place is a finding.
- **Nothing missing.** A PWA feature I can't find, or that does less, is a finding. Say where you looked.

## Deliberate differences (not findings)

- System sheets with detents instead of the PWA's bottom sheet; full-screen system forms.
- The OS contact picker, the share sheet instead of downloads, OS push instead of web push.
- A welcome sheet listing what the app does instead of the spotlight tour; an inline tip in the calendar.
- The inbox is entered from Profil; the map's menu is a glass circle above the tab bar, on the map only.
- In this simulator: iOS's Automatic Strong Password in "Konto erstellen", and dev-build overlays.

## Not checkable in the simulator (mark `not verified`, don't fail)

Push delivery, the camera, the device's address book, going offline, haptics. Name each one you skipped.
