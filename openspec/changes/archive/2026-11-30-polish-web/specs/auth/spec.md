## ADDED Requirements

### Requirement: Sign-in pages on the web

On the web, `/` SHALL be a start page with the app's title, its line about planning tours with
friends, and two actions, "Anmelden" and "Konto erstellen", over the hero image. "Anmelden" SHALL
open `/auth/sign-in` with email and password, which signs in as in "Sign in with a password", and
"Ohne Passwort anmelden", which sends the email code for the address entered and continues at
`/auth/verify-otp`, the PWA's code page. "Konto erstellen" SHALL open `/auth/sign-up`, which creates
the account as in "Account creation with a password". The fields SHALL carry the browser's autofill
hints, so the password manager offers and saves the pair. Each page SHALL have a way back to the
start page. Where the browser supports passkeys for `tourenbuddy.ch` (the page is served there),
the sign-in page SHALL also offer "Mit Passkey anmelden" as in "Sign in with a passkey", through the
browser's passkey dialog; anywhere else it SHALL offer none.

#### Scenario: Password sign-in in the browser

- **WHEN** a user with a password enters email and password at `/auth/sign-in` and signs in
- **THEN** the map shows at `/map`

#### Scenario: The code, as before

- **WHEN** a user enters only the email at `/auth/sign-in` and chooses "Ohne Passwort anmelden"
- **THEN** the code page shows for that address and the code signs them in

#### Scenario: Wrong password

- **WHEN** the password is wrong
- **THEN** the page says the email or the password is wrong, points at the code, and keeps the
  email

#### Scenario: New account on the web

- **WHEN** a user enters a new address and a password of at least 8 characters at `/auth/sign-up`
- **THEN** the code page shows; the code signs them in and sets the password

### Requirement: Password set from Profile on the web

On the web, Profile SHALL offer "Passwort festlegen" in its account section, which opens a dialog
behaving as "Password set from the Profile tab", and closing it SHALL return to Profile.

#### Scenario: Setting a password on the web

- **WHEN** the user sets a password of at least 8 characters in Profile
- **THEN** the dialog closes and a later sign-in with that password succeeds

### Requirement: Passkeys on the web

Where the browser supports passkeys for `tourenbuddy.ch`, Profile SHALL offer "Passkeys", which
lists, adds and deletes passkeys as in "Passkeys managed from the Profile tab", through the
browser's passkey dialog. A passkey registered on the iPhone SHALL sign in on the web and the other
way round (one relying party).

#### Scenario: Passkey from the iPhone

- **WHEN** a user who added a passkey in the iOS app, synced through iCloud Keychain, chooses "Mit
  Passkey anmelden" in Safari on `tourenbuddy.ch`
- **THEN** they are signed in and the map shows

#### Scenario: Local or preview build

- **WHEN** the web app runs on `localhost` or a preview domain
- **THEN** neither the sign-in page nor Profile shows anything about passkeys

## MODIFIED Requirements

### Requirement: Sign in with a passkey

On iOS, where the system supports passkeys, and on the web served on `tourenbuddy.ch` in a browser
that supports them, the sign-in screen SHALL offer sign-in with a passkey through the system's or
browser's passkey dialog (Face ID, Touch ID, Windows Hello, a security key), without an email
address. The app SHALL be associated with the relying party domain `tourenbuddy.ch`, which SHALL list
the app. Android SHALL NOT offer passkeys.

#### Scenario: Passkey sign-in

- **WHEN** a user with a passkey for TourenBuddy on the device chooses sign-in with a passkey and
  confirms with Face ID
- **THEN** the user becomes authenticated as the passkey's account and the app shows the Map

#### Scenario: User cancels the system sheet

- **WHEN** the user dismisses the passkey sheet
- **THEN** the screen shows no error and stays as it was

#### Scenario: No passkey on the device

- **WHEN** the device has no passkey for TourenBuddy
- **THEN** the screen says that no passkey was found and suggests another way to sign in

#### Scenario: Passkey deleted on the server

- **WHEN** the user picks a passkey that the auth server no longer knows
- **THEN** the screen says the passkey is no longer valid, and the app reports the credential to
  the system as unknown so that it is no longer offered where the system supports that

#### Scenario: Android

- **WHEN** the sign-in screen shows on Android
- **THEN** it offers no passkey action
