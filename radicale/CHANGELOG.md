# Changelog

## 1.0.1 – 2026-11-29
- The example username is now `me`. Your existing users are not changed.
- Published in the Home Cloud apps repository on GitHub, so Home Assistant can install and update it from there.

## 1.0.0 – 2026-11-29
- First release: Radicale 3.9.2 calendar and contacts server.
- Accounts come from the Configuration tab. Passwords are stored as bcrypt hashes.
- Each account starts with a "Calendar" (events and reminders) and a "Contacts" address book, so iPhones find them straight away.
- Optional shared account (e.g. `family`) with a shared Family calendar and contacts that everyone adds as a second account.
- Each person can only see their own calendars. Failed logins are slowed down.
