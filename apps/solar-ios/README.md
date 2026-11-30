# Solar iOS 1.1.0

Native SwiftUI companion app for the Solar Home Assistant add-on.
This pass significantly expands on the original phase 1 (live
dashboard only) to also cover historical charts and the event log,
while still deliberately stopping short of the full web app's
feature set - see "Still not in this pass" below.

## What's included now

**Dashboard tab** - live PV/battery/grid/load, excess power, kWh
today, days buffer, 30-day grid import, and now active fault/warning
banners (decoded server-side from Solar's verified SNA3000-6000 WPV
code tables, so this app never holds its own copy to drift out of
sync).

**History tab** - a segmented picker across four views, all backed
by endpoints that already existed in Solar's web app (no new backend
work needed for these):
- 24h power pattern (solar/load/battery overlaid)
- Daily battery % dropped-to/ended-at
- Battery usage and solar-covered usage per day
- Daily peak usage, with month-by-month navigation

**Events tab** - the full event log (faults/warnings becoming
active or clearing, notifications sent, detected spikes), most
recent first.

**Settings** - still just the address + API key, reached via the
gear icon on the Dashboard tab.

## Files

- `SolarApp.swift` - app entry point, now a three-tab `TabView`
- `DashboardData.swift` - every data model, matching each backend
  endpoint's JSON shape field for field
- `SolarAPI.swift` - networking, one shared generic `get<T>` helper
  behind every endpoint call
- `DashboardView.swift` - the live dashboard screen
- `HistoryView.swift` - the four historical chart views (uses
  Apple's native Charts framework, iOS 16+)
- `EventLogView.swift` - the event log screen
- `SettingsView.swift` - address and API key entry

## Requires

- **iOS 16 or later** (the Charts framework used in `HistoryView.swift`
  needs it)
- **Solar v1.20.0 or later** (the `/api/ios-dashboard` endpoint
  gained fault/warning fields in this version; the four history
  endpoints it reuses have existed since earlier versions)

## Setting this up in Xcode

Same as before - these are source files, not a buildable project:

1. File -> New -> Project -> iOS -> App, SwiftUI interface
2. Delete the auto-generated `ContentView.swift` and
   `<ProjectName>App.swift`
3. Drag all seven `.swift` files into the project navigator (Copy
   items if needed)
4. Build and run

Verified before this was written: every brace and parenthesis
balances across all seven files, every Charts-framework component
used has `import Charts` in that file, and every custom type
referenced is actually defined somewhere in the project. None of
that is a substitute for Xcode's own compiler - it's what could
actually be checked without one.

## Allow plain HTTP to your Home Assistant

Solar's direct-access port (8301) serves plain HTTP. iOS blocks plain-HTTP
connections by default (App Transport Security), so without this the app shows
a network error even when the address and API key are right. In the target's
**Info** tab (or `Info.plist`) add:

```xml
<key>NSAppTransportSecurity</key>
<dict>
    <!-- LAN IP addresses and .local names -->
    <key>NSAllowsLocalNetworking</key>
    <true/>
    <!-- Tailscale MagicDNS names (Tailscale already encrypts the connection) -->
    <key>NSExceptionDomains</key>
    <dict>
        <key>ts.net</key>
        <dict>
            <key>NSIncludesSubdomains</key>
            <true/>
            <key>NSExceptionAllowsInsecureHTTPLoads</key>
            <true/>
        </dict>
    </dict>
</dict>
<key>NSLocalNetworkUsageDescription</key>
<string>Solar connects to your Home Assistant on your home network.</string>
```

A Tailscale IP address (100.x.y.z) isn't covered by either rule. Use the
MagicDNS name instead, or add `NSAllowsArbitraryLoads` if you have to.

The API key is kept in `UserDefaults`, which is fine for a personal TestFlight
build. Move it to the Keychain before sharing the app more widely.

## Still not in this pass

Real, scoped-out follow-up work, not a vague "later":
- Per-appliance daily usage and the "tracked entities" management UI
  (add/remove/auto-detect) - this one's genuinely complex and arguably
  belongs on the web app anyway, where it's actually configured
- The generator fuel cost tracker (pending-session review, manual
  entries, CSV export)
- The "Home Assistant's history" backfill view for per-appliance usage
- Push notifications for fault/warning/EPS events (needs Apple Push
  Notification service infrastructure, not set up yet)
- Widgets / Lock Screen complications
- Any write actions (toggling appliances, changing settings) - this
  app is read-only by design so far
