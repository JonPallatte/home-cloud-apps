# Cudy Sentinel

> **Tip:** the add-on has a full illustrated guide built in. Open Cudy Sentinel and go to **Settings → User guide**.

![Overview](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/overview.png) ![Traffic](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/traffic-tv.png) ![Privacy report](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/privacy-report.png) ![Alarm](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/alarm.png)

Smart monitoring, security and control for Cudy routers, with an iPhone-style
app that opens from the Home Assistant sidebar.

## What it does

| Feature | Stock Cudy firmware | Cudy + OpenWrt (SSH) |
|---|---|---|
| Live per-device download/upload speed | ✅ | ✅ (exact byte counters) |
| Device types (phones, TVs, consoles, IoT…) and usage per type | ✅ | ✅ |
| New device alerts + quarantine until approved | ✅ | ✅ |
| Bandwidth hog alerts | ✅ | ✅ |
| Block internet per device, bedtime schedules | ✅ | ✅ |
| Ad, tracker, malware and phishing blocking (DNS shield) | ✅ | ✅ |
| Block social, streaming, gaming, adult and more per device | ✅ | ✅ |
| Stop apps bypassing the filter with their own DNS | ✅ (DNS) | ✅ (DNS + firewall) |
| Smart priority: notify when a low-priority device hogs the line | ✅ | ✅ |
| Smart priority: pause low-priority hogs | ✅ | ✅ |
| Smart priority: throttle low-priority hogs | — | ✅ |
| Block BitTorrent, QUIC, VPN, remote access, outbound mail per device | — | ✅ |
| Malware behaviour (random-domain/DGA) detection | ✅ | ✅ |
| Security score with fixes | ✅ | ✅ |
| Multiple VPNs, chosen per device | ✅ (gateway mode / Cudy VPN) | ✅ |

The stock Cudy firmware has no API, so the add-on logs into the router's own
web page the same way your browser does (using the open-source
[ha-cudy-router](https://github.com/usersaynoso/ha-cudy-router) client, GPL-3.0).

## Setup

1. **Give Home Assistant a fixed IP** (DHCP reservation in the Cudy app or a
   static IP in HA's network settings). The DNS shield lives on that IP.
2. Install and start the add-on, then open **Network** in the sidebar and tap
   **Sign in to router**. The router's address is filled in for you (stock Cudy
   default is `http://192.168.10.1`); enter the admin password you use on the
   Cudy web page. Sentinel tests the login and tells you if the address or the
   password is wrong. You only need the main router; mesh nodes come through it.
   - In **Configuration** set `wan_down_mbps` / `wan_up_mbps` to your fibre
     speeds and, optionally, `notify_service`, e.g. `notify.mobile_app_jons_iphone`.
   - Routers can still be listed in Configuration instead; a login saved in the
     app takes priority.
3. **Point your network at the shield**: in the Cudy web page open the LAN /
   DHCP server settings and set the DNS server to Home Assistant's IP. Devices
   pick it up when they reconnect (toggle Wi-Fi on a phone to test).
   - Leaving a second DNS server empty gives the strongest filtering. If you
     add one (e.g. 1.1.1.1) the network keeps working when Home Assistant is
     down, but some lookups will skip the filter.
   - If AdGuard Home or Pi-hole is already running on port 53, stop it or set
     `dns_enabled: false`.

Try it first with `demo_mode: true` to explore the app with a simulated network.

## VPNs: several at once, chosen per device

Open **Settings → VPN connections → Add VPN**, give it a name, choose where it
runs, then paste or pick the provider's config file (WireGuard `.conf` or
OpenVPN `.ovpn` with your VPN username and password). Add as many as you like,
for example Surfshark UK for the Apple TV, Proton NL for the laptop, and leave
everything else on the normal line. Assign devices from the VPN's page or from
**Send via** on any device.

Each VPN has:
- **Kill switch** (on by default): if the tunnel drops, its devices lose
  internet instead of silently using your normal connection.
- **Use the VPN's DNS**: lookups from those devices still pass through the ad
  and threat shield, then go to the VPN's DNS through the tunnel, so streaming
  apps see the right country and nothing leaks.

Where a VPN can run:

| Runs on | Firmware | How many VPNs | What you do on the device |
|---|---|---|---|
| **Cudy router (OpenWrt)** | OpenWrt + SSH driver | up to 10 | Nothing |
| **Home Assistant (gateway mode)** | Any, including stock Cudy | up to 10 | Set a manual IP and use Home Assistant's IP as the router/gateway |
| **Cudy built-in VPN** | Stock Cudy | 1 (set up in the Cudy app) | Nothing |

Notes:
- **OpenWrt** needs these packages once:
  `opkg install kmod-wireguard wireguard-tools ip-full openvpn-openssl`
  (`apk add …` on OpenWrt 25+). Sentinel adds a `csvpn` firewall zone and
  re-creates tunnels after a router reboot. It also blocks IPv6 for VPN'd
  devices when the kill switch is on, so nothing leaks around the tunnel.
- **Gateway mode**: the VPN page shows a ✓ once a device's traffic actually
  reaches the tunnel. Turn off IPv6 on those devices (or on the router) so
  IPv6 traffic can't skip the tunnel. When the add-on stops, it removes its
  tunnels and routes from the Home Assistant machine.
- Tunnels use their own routing tables, so Home Assistant itself and your
  Tailscale setup keep using the normal line.
- Private keys and passwords are stored only in the add-on's private `/data`
  folder and are never sent back to the app.

## Internet health, speed tests and ISP switching

**Overview → Internet** (or Settings → Internet & speed tests):
- **Speed test** runs from Home Assistant through your router using Cloudflare's
  speed test service. Schedule it (hourly to daily) and get an alert when the
  download drops below a share of `wan_down_mbps`.
- **Outage monitor** pings 1.1.1.1 and 8.8.8.8 every 30 seconds (and your
  router), keeps latency history, and alerts "Internet is down" / "Internet is
  back after N min". It tells you whether the router or the line failed.
- **Ping** and **Traceroute** tools for any host, with history.

**Internet connections**: tap **Import current connection from router** first -
this saves your existing PPPoE login and confirms Sentinel can read your Cudy's
internet settings. Then **Add another ISP** for each account (PPPoE username and
password, DHCP or static; VLAN ID if your fibre provider needs one). Tap **Use**
to switch. Sentinel remembers the working settings, applies the new ones and
waits up to 90 seconds for the internet; if it doesn't come up it automatically
puts the old connection back and tells you.

## Smart home watch (offline alerts)

**Overview → Smart home watch**: smart plugs, sensors, cameras, speakers and
other IoT devices are detected automatically and watched. A device counts as
offline only when the router stops listing it **and** it stops answering pings
for the grace period (default 3 minutes), so Wi-Fi power-saving doesn't cause
false alarms.

Create a group such as **🐠 Fish tank** with the pump and heater plugs, mark it
**Critical** and choose how quickly to alert (1-15 minutes). Critical alerts use
iPhone critical notifications that sound even on silent: set `notify_service`
(e.g. `notify.mobile_app_jons_iphone`) in the add-on options and allow Critical
Alerts for the Home Assistant app in iPhone Settings → Home Assistant →
Notifications. You also get a "back online" message with how long it was down.

## Alarm & cameras

Open the **Alarm** tab. The big buttons set the mode: **Disarmed**, **Home**, **Night** or **Away**. Each camera watches only in the modes you tick, so indoor cameras can be Away-only.

**Adding cameras** (Alarm → Add):
- **From Home Assistant.** Any `camera.*` entity works: Reolink, Tapo, ONVIF, Frigate and so on. No passwords are stored in Sentinel. If Home Assistant has a motion sensor for the camera (e.g. `binary_sensor.porch_motion`), it's paired automatically.
- **Found on your network.** Cameras Sentinel has seen on the router are listed with their make pre-selected. You only add the camera's username and password.
- **Enter details.** Pick the make, then enter the IP, username and password. For other makes, paste a snapshot (`http://…jpg`) and/or RTSP address. Tap **Test** to see a picture before saving.

| Make | What Sentinel uses |
| --- | --- |
| Hikvision / Annke / HiLook | ISAPI snapshot + RTSP (digest login) |
| Dahua / Imou / Amcrest | snapshot.cgi + RTSP |
| Reolink | API snapshot + RTSP |
| EZVIZ | RTSP (password = verification code on the camera label; enable local RTSP in the EZVIZ app) |
| Tapo | RTSP with the *camera account* you create in the Tapo app (Camera settings → Advanced → Camera account) |
| Uniview | snapshot + RTSP |

**When something happens while armed:**
- Your iPhone gets a **critical alert with a picture**. It sounds even on silent once Critical Alerts are allowed for the Home Assistant app.
- Any sirens, lights, switches or scripts ticked in *Alarm settings* turn on.
- Pictures and a clip are saved under **Media → My media → cudy_sentinel**. The clip is 30 s by default, and old events are cleaned up by age and size.
- If a camera stops sending pictures you get an alert, which is critical while armed because it could be tampering. You get another alert when it's back.

**Motion detection.** Sentinel uses the camera's own motion sensor in Home Assistant when there is one, as it's the most reliable option. Otherwise Sentinel compares pictures every 1–2 s while armed. It needs two changed frames in a row, and ignores lights switching on and IR night mode. Set the sensitivity per camera.

**Existing alarm panel.** Any `alarm_control_panel` in Home Assistant (Paradox, IDS, Texecom via an integration, etc.) appears in the Alarm tab. You can arm and disarm it there. In *Alarm settings → Follow this panel* you can link it: arming in Sentinel arms the panel and vice versa. A triggered panel always sends a critical alert. Save the panel code there if it needs one.

## Guest Wi-Fi

Tap **ON** on the Guest Wi-Fi card on Overview (or Settings → Guest Wi-Fi) before your guest joins. While it's on:

1. Any **new** device that joins gets internet for **30 minutes** (you can change this). Devices you already know are not affected.
2. You get a push: *"Guest joined: Galaxy-S24 – code 500901"*.
3. Their phone pops up a **sign-in page** with a countdown. They can type their name, tap **Ask … for access** (your name, set under Guest Wi-Fi), and enter the code you give them.
4. A correct code allows them for good, or for 1 day / 1 week / 30 days (your choice in settings). Without a code the device is **blocked** when the time is up. You can still approve, extend, block or forget any guest from the app.

Add your guest Wi-Fi name and password to show a **QR code** guests can scan to join.

How it works, and what it needs:
- The sign-in page relies on Sentinel being your network's DNS (see Setup). Sentinel answers the phone's "is there internet?" check with the guest page.
- The page runs on **port 80** of Home Assistant by default. Change it in **Guest Wi-Fi → Sign-in page**: type a port or tap *Pick a free port*. The screen lists every port already in use on Home Assistant and which add-on uses it, where Home Assistant shares that.
- Phones only look for a sign-in page on port 80, so that's the only port where it **pops up by itself**. On any other port guests still get their time limit and you still get their codes. They open the page from the link or QR code shown on the Guest Wi-Fi screen (also included in your "guest joined" alert).
- Best used with your Cudy's own **guest network** turned on (Cudy app → Wi-Fi → Guest Wi-Fi), so guests can't see your other devices.
- Phones with "private Wi-Fi address" turned on count as new each time they change address. That's what you want for guests.

## Traffic inspector (Wireshark-style)

Open the **Traffic** tab → **Live**. Every DNS lookup, new connection and captured packet appears as one line, newest first:
- **Line colours:** red = blocked, orange = tracking or data sharing, yellow = unencrypted, blue = encrypted web, purple = DNS lookup.
- **Narrowing down:** use the quick filters (Flagged, Blocked, Web, Lookups, Unencrypted, Packets), the device button, or type a **display filter** and press Enter.
- **Details:** tap any line to see it layer by layer, with the raw bytes for captured packets. From there you can **Follow this conversation**, open the device's **Privacy report**, or block the address for that device.

**Display filters** use a simplified Wireshark language:

| Example | Shows |
|---|---|
| `device contains "TV"` | everything from devices with TV in the name |
| `tls.sni contains "lg"` | encrypted connections to servers with "lg" in the name |
| `ip.dst == 34.120.1.10` | traffic to one address |
| `tcp.port == 443 or udp.port == 443` | secure web (HTTPS and QUIC) |
| `category == ads \|\| blocked` | advertising, or anything Sentinel blocked |
| `domain matches "(acr\|metrics\|telemetry)"` | pattern match on server names |
| `not dns and internet` | traffic leaving your network, without lookups |

- **Fields:** device, mac, ip.addr, ip.src, ip.dst, host, port, tcp.port, udp.port, dst.port, domain (also dns.qry.name, tls.sni, http.host), app, category, proto, frame.len, info, source.
- **Operators:** == != > < >= <= contains matches, combined with and/or/not and brackets.
- **Bare words:** dns, tcp, udp, tls, quic, http, icmp, arp, ssdp, dhcp, blocked, ads, trackers, tracking, plain, flagged, local, internet, packet, conn, lookup.

**Analyse** (the button under the filter) holds Wireshark's main tools, each with an ⓘ explanation:
- **Capture packets:** record a device's real packets for 15 s to 10 min. They stream into Live and are saved as **.pcap** to open in Wireshark.
- **Conversations:** device ⇄ server pairs with lines, data each way, duration and ports.
- **Endpoints:** every server and address, and which devices contacted it.
- **Protocol hierarchy:** what share of traffic is DNS, TLS, QUIC, HTTP…, and how much is encrypted.
- **I/O graph:** activity over time, with tracking shown in orange. Regular bursts every few minutes from a TV are typical of viewing-data reporting.
- **Expert info:** data-sharing services, unencrypted connections, malware, DNS bypass, unusual ports and new trackers, each explained.

**What can be captured.** Sentinel always sees every device's DNS lookups. Packets and connections need:
- **A Cudy running OpenWrt** (added with SSH). Install tcpdump once with `opkg update && opkg install tcpdump-mini`. This sees everything.
- **Or the Home Assistant machine.** It sees traffic routed through Home Assistant (gateway / VPN mode), DNS, and device announcements.

With stock Cudy firmware, other traffic goes straight through the router and can't be captured. Encrypted content (HTTPS, QUIC) can't be read by anyone, Wireshark included. You see who talked to where, when and how much.

## Leak finder (privacy reports)

**Traffic → Leaks** checks every device; tap one for its report. It's also under **Privacy report** on each device's page. Sentinel looks for:
- **Shares what you watch:** TV automatic content recognition (ACR) services such as Samsung ACR, LG / Alphonso, Vizio Inscape, Samba TV and Gracenote. ACR fingerprints whatever is on screen (apps, antenna, HDMI, even a laptop showing a website) and reports it for advertising.
- **Ads and usage tracking:** advertising and telemetry services, including well-known app analytics.
- **Sends more than it receives:** servers that got more data from the device than they sent back. This needs connection data.
- **Unencrypted connections, and hiding its lookups:** DNS-over-HTTPS/TLS bypass, plus iCloud Private Relay, which is explained as a privacy feature rather than a leak.

Each finding explains what it means. **Block these for [device]** stops those addresses for that device only; unblock any time at the bottom of the report.

Blocking on the network works best together with the TV's own settings. Switch off "Viewing information services", "Live Plus", "Smart interactivity" or "Interest-based ads", depending on the brand.

## Usage tracker

**Settings → Usage tracker**, or the *Usage today* card on Overview, shows which apps and sites were used, on which device, and for how long. Choose today, 7 days or 30 days. Tap an app to see who used it and on which days; tap a device for its own breakdown. Each device's page also shows *Usage today*.

How time is worked out:
- **Measured:** with a Cudy on OpenWrt, or devices routed through Home Assistant, Sentinel sees each connection's traffic. A minute counts when the device moved a meaningful amount of data with that app.
- **Estimated:** on stock Cudy firmware Sentinel only sees DNS lookups. Lookups for the same app less than 4 minutes apart count as continuous use. Apps that check in quietly in the background can be over-counted a little.

Sentinel can't read what's inside the traffic: almost everything is encrypted (HTTPS), and that's a good thing. It tells you *which service, when and how much*, not what was said or watched. Let the people in your home know it's on.

## Ports & connections

**Settings → Ports & connections** lists every remote port your devices used today, 7 or 30 days. It shows the service name (443 = secure web, 3074 = online gaming, 554 = camera stream…), how many devices used it, and the data moved. Tap a port to see which devices used it. A device's page shows its **connections right now**: which app or site, port and data.

Ports marked **Check** (Telnet, remote desktop, torrents, Windows file sharing to the internet) also send you an alert, at most once a day per device.

This needs connection data: a Cudy running OpenWrt added with SSH (Sentinel switches on byte counting for you), or devices routed through Home Assistant. Stock Cudy firmware doesn't share it.

## Home map

**Settings → Home map** (or the Home map card on Overview):

1. **Pick a layout** (apartment, single-storey house, double storey), or start blank.
2. **Rooms:**
   - drag on empty space to draw a room
   - drag a room to move it, or drag its corner square to resize it
   - tap a room to rename it, recolour it or delete it
   - add, rename or delete floors under the map
3. **Routers:** choose your main router or a mesh satellite from the list, then tap where it stands. The next unplaced one is chosen for you. Drag a placed router to move it, or tap it to remove it.
4. **Live:** every online device appears around the router or satellite it's connected to. A dashed line means Wi-Fi and a solid line means a cable. Tap a router for its device list, or a device to open it. The lists under the map show band, signal strength and speed, and refresh every 10 seconds.

Wired or fixed devices can be **pinned to a room** from their device page (*Pin to a room*). Each device page shows where Sentinel thinks it is.

With stock Cudy firmware and mesh, Sentinel reads each satellite's device list to know who is connected where. A single router or an OpenWrt router shows everything on that router.

## Why a block might not work, and what Sentinel does about it

App blocks work by refusing the app's lookups. Three things can get in the way:

| Problem | What Sentinel does |
|---|---|
| The app was already connected when the block started (WhatsApp, Instagram and TikTok keep connections open for hours) | **Apply straight away** (per rule, on by default) closes the device's open connections when the block starts. On OpenWrt it drops them with no outage; on stock firmware the device reconnects for about 10 seconds. |
| The app uses hard-coded server addresses | On an OpenWrt Cudy, the app's server addresses are also blocked in the firewall for that device. |
| The device doesn't use Sentinel for lookups | A warning appears on the device page and when you save a rule. Fix it by setting the router's DHCP DNS to Home Assistant's address, turning off IPv6 DNS from the router, and removing any custom or "Private DNS" on the device. On iPhones, turn off iCloud Private Relay and "Limit IP Address Tracking" for your home Wi-Fi. |

## Block rules (WhatsApp, Facebook, TikTok…)

Shield → **Block rules** → **New block rule**: pick the apps (WhatsApp, Facebook,
TikTok, Instagram, YouTube, Snapchat, Netflix, Roblox, or your own), the devices
and **Always** or **At set times** (e.g. 21:00 until 06:00 on weekdays).

To build your own app from real traffic, tap any lookup in the Shield or Activity
log → **Add to an app & block on a schedule** → choose the whole site
(e.g. `whatsapp.net`) or just that address → pick an app or create a new one.

Apps notice a block the next time they look up their servers, usually within a
minute. Every blocked attempt is recorded with the device, time, address and the
rule or reason; see Shield → **Blocked attempts today**, each device's page, or
Activity → Lookups → Blocked only. Turn on **Alert me when someone tries** in a
rule to get a notification. Rules need the device to use the DNS shield (see Setup step 3).

## History & logs

Every lookup, per-minute traffic for each device, daily usage and every alert
is kept for **2 years** by default (Settings → History & logs: 90 days to 5
years). Search any day in **Activity → Lookups / Alerts**, view charts up to a
year, and download CSV files under **Settings → Export logs**. Two years for a
busy home is typically a few GB in the add-on's own storage.

While the app is open, Sentinel reads the router every 2 seconds (1-10 s in
Settings); otherwise every 10 seconds (`poll_interval`).

## Direct link with Face ID

1. Open Sentinel from the Home Assistant sidebar → Settings → **Direct link &
   Face ID** → choose a simple password → **Turn on direct link**.
2. Tap **Install the security profile** (or open `http://<home-assistant-ip>:8099/setup`
   in Safari on the iPhone) and follow the steps: download the profile, install it
   in Settings, then enable full trust under Settings → General → About →
   Certificate Trust Settings.
3. Open **https://sentinel.home.arpa:8443**, sign in with the password, tap
   **Turn on Face ID**, then Share → **Add to Home Screen**.

How it stays safe: the certificate authority Sentinel creates is limited (by
X.509 name constraints) to `sentinel.home.arpa` and private IP ranges, so it
can't be used to impersonate any real website. Passwords are stored as scrypt
hashes, Face ID uses passkeys that never leave your iPhone, repeated wrong
passwords are slowed down, and sessions lock after an hour idle (adjustable).
The name only resolves through Sentinel's DNS shield, so it works at home; never
port-forward port 8443. Already have a Let's Encrypt/DuckDNS certificate in
`/ssl`? Set `tls_certfile`, `tls_keyfile` and `local_hostname` to that name and
skip the profile.

## Using it from your iPhone

- In the **Home Assistant app** it's in the sidebar as **Network**. This is the
  simplest and safest option and works away from home over Nabu Casa or Tailscale.
- For a full-screen app with Face ID, use the direct link above.

## Smart priority (load balancing)

Give each device a priority (Critical, High, Normal, Low) on its page. When
downloads fill more than the congestion threshold (85% by default) of your line,
Sentinel looks for heavy users that have a **lower** priority than someone else
who is actively online, and then:

- **Notify**: tells you who is hogging the line.
- **Pause**: switches that device's internet off for the hold time (stock firmware).
- **Throttle**: caps it to a share of your line for the hold time (OpenWrt).

Critical and High devices are never limited. If all heavy users share the same
priority nothing is changed, because there's nobody to favour.

## Upgrading the router to OpenWrt (optional)

Many Cudy models (for example WR3000E/S/H/P, X6, M3000 and TR3000) are
officially supported by OpenWrt, and Cudy publishes signed "intermediate"
images to make flashing easy. Follow the page for your exact model on
openwrt.org. Afterwards:

- set the router type to `openwrt_ssh`, host `192.168.1.1`, username `root`
  and the password (or `ssh_key_path` to a key in `/ssl` or `/share`);
- under **Network → Firewall**, **turn off software and hardware flow
  offloading**, otherwise offloaded traffic skips the counters and throttling.

Sentinel adds its own `inet cudysentinel` nftables table and re-applies it after
a router reboot. Nothing else on the router is changed.

## Home Assistant extras

- Sensors: `sensor.cudy_sentinel_download`, `_upload`, `_devices_online`,
  `_dns_blocked`, `_security_score`.
- Every alert fires an event `cudy_sentinel_alert` (`level`, `kind`, `title`,
  `message`, `mac`) for your own automations. Kinds: `new_device`, `threat`,
  `dga`, `bandwidth`, `qos`, `router`, `control`.

## Limits worth knowing

- On stock firmware, per-device speeds are what the Cudy page reports, which is
  refreshed every few seconds by the router.
- DNS filtering can't see inside apps that hard-code IP addresses, and it
  doesn't stop a determined user on a VPN. The OpenWrt firewall rules close
  most of those gaps.
- Device types are guessed from the device name and maker; tap a device to
  correct it.
- Live camera view in the app is an MJPEG stream of 1–2 pictures a second (HA cameras
  are passed through at their own rate). For smooth full-frame-rate video use the
  camera's own app; Sentinel is about alerts and evidence.
- Recording from RTSP keeps the camera's video as-is (no re-encoding), so it's light
  on the Home Assistant PC. Clips from snapshot-only cameras are 1–2 frames a second.
- Guest Wi-Fi works by device (MAC address). A guest who disconnects and changes
  their phone's private address shows up as a new guest.
