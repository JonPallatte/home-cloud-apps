# Solar

An isolated test copy of Power Dashboard - same codebase, own slug, own
`/data`. Installing, running, or removing this one can't touch your main
Power Dashboard install's settings, automation rules, or history.

Exists specifically to try the new WebSocket-based inverter model
detection feature on real hardware before it's trusted in the main build.
Once confirmed working, the change can be ported back into Power Dashboard
directly and this copy can be removed.

Starts with empty data - nothing carries over automatically. If you want
to test against your real settings and history, use Power Dashboard's own
Backup & restore (System tab) to export a backup, then import it here once
both are installed.

Direct API access (for the iOS app, etc.) uses host port 8301, not Power
Dashboard's 8300 - kept distinct so the two can run side by side without
a port conflict if you ever install both at once.

## Direct webpage login

You can open `http://<your-home-assistant-host>:8301` directly in a
browser and sign in with a password, without going through Home Assistant
at all. The password itself can only be set or changed from System
settings inside the normal Home Assistant-ingress UI - never from the
direct-access side, so a leaked session cookie or the iOS app's API key
could never be used to change it. Sign-in is rate-limited after 5 failed
attempts (60 second cooldown). Sessions last 30 days and live in memory
only (not written to disk), so an add-on restart simply means signing in
again.

This is only as secure as the network it's reachable on - it's designed
for access over Tailscale (which encrypts the connection itself), not for
exposing port 8301 directly to the open internet.
