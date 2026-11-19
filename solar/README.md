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
