# Changelog

## 0.8.1
- **Now published on GitHub** in [JonPallatte/home-cloud-apps](https://github.com/JonPallatte/home-cloud-apps). Add the repository to Home Assistant once and updates arrive automatically.
- **Backup & restore** (Settings): download everything Sentinel keeps as a backup file and restore it on another install. This covers settings, devices, rules, VPNs, ISP logins, passkeys, the iPhone certificate and 2 years of history. Use it to move from a local add-on folder to the GitHub install. Camera clips stay in Home Assistant's media folder and carry over by themselves.

## 0.8.0
- **Home map:** draw your home floor by floor with room blocks, or start from a layout (apartment, house, double storey). Place each router and mesh satellite where it stands, and devices appear live around the one they're actually connected to, with Wi-Fi band, signal and speed.
  - Pin wired or fixed devices (PC, TV, printer) to a room.
  - Each device page shows where it is, e.g. "Lounge · Ground floor" or "Connected to Upstairs · 5G · -58 dBm".
  - On stock Cudy firmware, Sentinel now reads each mesh satellite's device list to know which devices are on which satellite.
- **App blocking fixes:**
  - Saving a block rule from a device page now returns to that device with the rule shown, instead of closing everything. Save errors are shown, and a signed-out session sends you to sign in.
  - **Apply straight away** (on by default): when a block starts, Sentinel closes the device's open app connections so apps like WhatsApp can't stay connected on an existing connection. On OpenWrt the connections are dropped, with no outage. On stock firmware the device is reconnected for about 10 seconds. This also happens when a scheduled rule starts.
  - On OpenWrt Cudys, active rules also block the apps' server addresses in the firewall for the chosen devices. This catches apps that use hard-coded addresses instead of a lookup.
  - Devices that aren't using Sentinel for lookups (router-supplied or IPv6 DNS, custom/"Private DNS", iCloud Private Relay) now show a warning on their device page and when you save a rule. That's the most common reason a block "doesn't work".

## 0.7.1
- **User guide built into the app:** Settings → User guide. Every feature is explained with screenshots, works offline, and follows light/dark mode.
- A full README with a feature tour, a "what Sentinel can see" table, install steps, troubleshooting and 27 current screenshots (dark and light).
- New add-on store description and intro page.

## 0.7.0
- **New Traffic tab:** one place for everything flowing through your network, with five sections: Live, Leaks, Usage, Ports and Shield. Shield moved in here.
- **Live traffic inspector (Wireshark-style):**
  - A colour-coded live list of every lookup, connection and captured packet.
  - Quick filters, a device picker, pause, and CSV export.
  - Display filters in a Wireshark-like language (`device contains "TV" and tls`, `ip.dst == …`, `tcp.port == 443`, `flagged`, `plain`…), with friendly errors and a guide of tappable examples.
  - Tap any line for its layer-by-layer details (Ethernet, IP, TCP/UDP, DNS, TLS server name, HTTP) and raw bytes, then follow the conversation, open the device's privacy report, or block the address for that device.
- **Packet capture:**
  - Captures from an OpenWrt Cudy (tcpdump over SSH) or the Home Assistant machine.
  - Choose device, duration (up to 10 min), capture filter, and headers-only or whole packets.
  - Saved as .pcap for Wireshark, decoded into Live as it runs.
- **Analyse tools:** Conversations, Endpoints, Protocol hierarchy, I/O graph and Expert info. Each comes with a plain-English "what this does / when to use it / how" explanation, plus a full inspector guide.
- **Leak finder:** a privacy report per device and a network-wide scan.
  - Flags TV viewing-data tracking (ACR: Samsung, LG/Alphonso, Vizio Inscape, Samba TV, Gracenote…), advertising, usage telemetry, uploads larger than downloads, unencrypted connections, DNS bypass and iCloud Private Relay.
  - Plain verdicts and explanations, including which TV settings to switch off.
  - One-tap blocking per device.
- The add-on now includes tcpdump and the NET_RAW permission for packet capture.

## 0.6.1
- Fix: after an update, iPhones (especially the home-screen app) could keep showing the previous version's screens, hiding new features. The app's files now carry the add-on version so every update loads fresh, and the app reloads itself if it detects old screens.

## 0.6.0
- **Usage tracker:** shows which apps and sites each device uses, for how long and how much data. Covers today, 7 days and 30 days, per app ("who used YouTube this week") and per device.
  - With an OpenWrt router, or devices routed through Home Assistant, time is measured from real traffic.
  - With stock Cudy firmware, time is estimated from DNS lookups.
- **Ports & connections:** shows which devices use which ports, and each device's open connections right now with the app or site behind them. You get alerts for risky ports (Telnet, remote desktop, torrents, file sharing leaving the network).
  - Connection data comes from OpenWrt routers (switched on automatically) and from Home Assistant itself.
- **Guest sign-in page port:** you can now pick any port from the app, with a "pick a free port" button and a list of every port already in use on the Home Assistant machine, named by add-on where possible. The page restarts on the new port immediately.
  - Off port 80, guests open the page from a link or QR code, which is shown in the app and in the join alert.
- The add-on now reads the Supervisor's add-on list (hassio_api) to name ports.

## 0.5.1
- Demo mode uses generic device names and a placeholder ISP login.
- Guest Wi-Fi: the "ask for access" name defaults to "the owner". Set your own name under Guest Wi-Fi.

## 0.5.0
- **Alarm & cameras** (new Alarm tab; Activity moved to Overview and Settings):
  - Disarmed, Home, Night and Away modes. You pick which modes each camera watches in.
  - Cameras come from Home Assistant (camera.* entities) or straight from the camera. Presets cover Hikvision, Dahua, Reolink, EZVIZ, Tapo and Uniview, or you can enter a snapshot or RTSP address yourself. A Test button shows a picture before you save. Cameras spotted on the network are offered with the right preset.
  - Live grid on the Alarm tab and full-screen live view (MJPEG).
  - Motion comes from the camera's Home Assistant motion sensor (matched automatically), or from Sentinel comparing pictures. The comparison ignores lights switching on and IR night mode.
  - Each alarm event keeps pictures plus a clip (30 s by default). Clips record from RTSP with ffmpeg, through Home Assistant's camera.record, or are stitched together from snapshots. They're stored in /media/cudy_sentinel, with clean-up by age and size.
  - Alarm alerts go to your iPhone as critical alerts with a picture. You can choose sirens, lights, switches or scripts to turn on when the alarm goes off.
  - Camera offline / tamper alerts, critical while armed, plus a "back online" alert.
  - Existing alarm panels (alarm_control_panel) can be armed and disarmed from the app. Optionally link one so it stays in sync with Sentinel both ways. A triggered panel always sends an alert.
- **Guest Wi-Fi** (one button on Overview):
  - While it's on, any new device that joins gets 30 minutes of internet (adjustable).
  - The guest's phone pops up a sign-in page with a countdown, where they can ask you for access and enter a code.
  - Each guest gets their own 6-digit code, sent to your iPhone when they join. They also get a reminder when 5 minutes are left.
  - No code means the device is blocked when the time runs out. You can approve, extend, block or forget any guest from the app.
  - Optional Wi-Fi QR code so guests can join by pointing their camera at it.
- Fix: settings saved in the app other than devices, VPNs and routers were lost on restart. That covered passkeys, block rules, app groups, ISP logins and IoT groups.

## 0.4.0
- Appearance: Automatic / Light / Dark (Settings), remembered per device.
- Internet health: built-in speed test (Cloudflare), scheduled tests (hourly to
  daily) with slow-line alerts, ping and traceroute tools, latency history and an
  outage monitor that alerts when the internet or the router drops and when it's
  back. Results kept with the rest of the history.
- Internet connections: save several ISP logins (PPPoE, DHCP, static, optional
  VLAN), import the router's current one, and switch with one tap. If the new
  connection doesn't come up within 90 s it automatically rolls back.
- Smart home watch: IoT devices are detected and watched; create groups such as
  "Fish tank", mark them critical (iPhone critical alerts that sound on silent)
  and get alerts when a device goes offline and when it's back.
- Brand detection: manufacturer from the MAC address using the full IEEE registry
  bundled offline; friendly brand names, monogram badges on device icons, better
  automatic device types (incl. speakers, printers, wearables). Device type stays
  automatic until you pick one yourself.

## 0.3.1
- Every lookup in the live log and history shows the device that made it (with
  its icon). Devices the router hasn't reported yet are identified from Home
  Assistant's own network table instead of showing a bare IP.
- Blocked lookups are recorded with the device, the time, what it tried to reach
  and why (rule name, ads, malware, your block list, internet off, category),
  kept for the full history period and included in CSV exports.
- New "Blocked attempts today" in Shield and "Blocked today" on each device,
  with drill-down to the domains and full blocked history.
- Live log can be filtered by device; tapping a lookup lets you open the device
  or see all its lookups.
- Block rules can alert you when someone tries a blocked app (max once per
  30 minutes per device).

## 0.3.0
- Block rules: block apps & sites (WhatsApp, Facebook and TikTok built in, plus
  Instagram, YouTube, Snapchat, Netflix, Roblox) on chosen devices, always or at
  set times (overnight supported). Build your own apps from any lookup in the
  logs ("Add to an app & block on a schedule").
- Faster: reads the router every 2 s while the app is open (1-10 s selectable),
  every 10 s in the background.
- History kept for 2 years (selectable 90 days to 5 years): every DNS lookup,
  per-minute traffic per device, alerts and daily usage. Searchable by day and
  device in Activity; chart ranges up to 1 year; CSV export.
- Direct link: https://sentinel.home.arpa:8443 with a simple password and Face ID
  (passkeys). Sentinel runs its own name-constrained local certificate authority;
  a one-time iPhone profile makes the link trusted. Sessions lock after idle time.

## 0.2.1
- Sign in to your Cudy router from inside the app (Overview and Settings), with
  a connection test that explains wrong addresses vs wrong passwords. The
  router address is detected automatically.
- Router connections never go through an HTTP proxy.
- VPN profiles now survive restarts.

## 0.2.0
- Multiple VPNs (WireGuard and OpenVPN) with per-device routing, kill switch
  and VPN DNS. Runs on an OpenWrt Cudy router, on Home Assistant (gateway
  mode), or uses the Cudy built-in VPN client.
- New add-on options: `vpn_gateway`. The add-on now asks for NET_ADMIN and
  /dev/net/tun for gateway mode.

## 0.1.0
- First release: live per-device traffic, device types, new-device alerts and
  quarantine, bandwidth alerts, DNS shield (ads, trackers, malware, categories),
  bedtime schedules, Smart priority (notify/pause/throttle), OpenWrt firewall
  rules, security score, iPhone-style UI, HA sensors and events.
