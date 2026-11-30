# Solar

A solar and battery dashboard for a Luxpower inverter (built around the SNA5000)
with Hubble batteries. It started as a test copy of Power Dashboard and grew into
the main build: live flow, decoded fault and warning codes, usage, clipping and
battery history, an event log, per-appliance usage, automation rules with an EPS
overload safety shutoff, a generator fuel cost tracker, forecasts, an asset
register and payback.

It has its own slug and its own `/data`, so it runs alongside Power Dashboard
without touching it. To bring your Power Dashboard settings and history across,
export a backup from Power Dashboard (System → Backup & restore) and restore it here.

The weather forecast and sunrise/sunset times use the home location set in
Home Assistant (Settings → System → General).

Direct API access (for the Solar iOS app) uses host port 8301, not Power
Dashboard's 8300, so the two can run side by side.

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
