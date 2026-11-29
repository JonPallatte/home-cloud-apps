<p align="center"><img src="https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/cudy_sentinel/logo.png" width="120" alt="Cudy Sentinel logo"></p>

<h1 align="center">Cudy Sentinel</h1>

<p align="center"><b>Smart security, privacy and control for Cudy routers.</b><br>
A Home Assistant add-on with an app that looks and feels native on your iPhone.</p>

<p align="center">
<img src="https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/overview.png" width="190" alt="Overview">
<img src="https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/traffic-tv.png" width="190" alt="Traffic inspector">
<img src="https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/privacy-report.png" width="190" alt="Privacy report">
<img src="https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/alarm.png" width="190" alt="Alarm and cameras">
</p>

---

Cudy Sentinel connects to your Cudy routers and turns a normal home network into one you can **see, understand and control**. It shows:
- every device and what it's doing, live
- which apps are used, by whom and for how long
- what your smart TV is sending home

It blocks ads, trackers and malware for the whole house, and lets you cut a device off, schedule app bans, route devices through VPNs, give guests timed Wi-Fi, and watch your cameras as a home alarm. Everything runs on your own Home Assistant machine; nothing goes to anyone's cloud.

> Current version: **0.8.1** · Licence: GPL-3.0 · Independent project, not affiliated with Cudy.

## Contents

- [Features at a glance](#features-at-a-glance)
- [Screenshots](#screenshots)
- [What each part does](#what-each-part-does)
  - [Overview](#overview) · [Devices](#devices) · [Traffic inspector](#traffic-inspector-wireshark-style) · [Leak finder](#leak-finder-privacy-reports) · [Usage tracker](#usage-tracker) · [Ports & connections](#ports--connections) · [Shield](#shield-ad-tracker-and-threat-blocking) · [Alarm & cameras](#alarm--cameras) · [Guest Wi-Fi](#guest-wi-fi) · [VPNs](#vpns-per-device) · [Internet health](#internet-health--isp-switching) · [Home map](#home-map) · [Smart home watch](#smart-home-watch) · [iPhone app & Face ID](#iphone-app--face-id)
- [What Sentinel can see](#what-sentinel-can-see-on-your-network)
- [Install](#install)
- [Requirements](#requirements)
- [Privacy](#privacy)
- [Troubleshooting](#troubleshooting)
- [Join the development community](#join-the-development-community)
- [Licence](#licence)

## Features at a glance

| | |
|---|---|
| **Live overview** | Speed in and out, every device online, alerts, internet health, all on one screen |
| **Devices** | Every device identified by maker and type; new devices flagged; per-device traffic history, priority and controls |
| **Firewall per device** | Cut internet, block traffic types, quarantine new devices, bedtime schedules |
| **Traffic inspector** | Wireshark-style live list, display filters, packet capture to .pcap, Conversations, Endpoints, Protocols, I/O graph and Expert info, each explained in plain English |
| **Leak finder** | Privacy report per device: TV viewing-data tracking (ACR), ads, telemetry, uploads, unencrypted traffic; one-tap blocking |
| **Usage tracker** | Which apps and sites each device uses, for how long and how much data, for today, 7 or 30 days |
| **Ports & connections** | Which devices use which ports, live connections per device, alerts for risky ports |
| **Shield** | Network-wide ad, tracker, malware and phishing blocking; app block rules on a schedule (WhatsApp, TikTok…) |
| **Alarm & cameras** | Home / Night / Away modes, live camera view, motion and tamper alerts with pictures and 30-second clips, sirens, alarm-panel link |
| **Guest Wi-Fi** | One button: new guests get 30 minutes, then need a code from you; Wi-Fi QR code |
| **VPN per device** | Several WireGuard / OpenVPN services, chosen per device, with a kill switch |
| **Smart priority** | Bandwidth hogs slowed in favour of important devices, automatically |
| **Internet health** | Scheduled speed tests, ping, traceroute, outage alerts, one-tap ISP switching with automatic rollback |
| **Home map** | Draw your home with room blocks, place each router and mesh satellite, and see every device live around the one it's connected to |
| **Smart home watch** | IoT devices found automatically; critical alerts (even on silent) when one goes offline |
| **History** | Every lookup and alert per device, kept 2 years, with CSV export |
| **iPhone app** | Native look, light and dark mode, home-screen app with Face ID sign-in |

## Screenshots

| Overview | Devices | A device | Device usage |
|---|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/overview.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/devices.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/device.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/device-usage.png) |

| Traffic: Live | Filtered to a TV | Packet details | Analyse tools |
|---|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/traffic.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/traffic-tv.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/packet.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/analyse.png) |

| Expert info | Conversations | I/O graph | Packet capture |
|---|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/expert.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/conversations.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/io-graph.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/capture.png) |

| Leaks | Privacy report | Usage tracker | Ports |
|---|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/leaks.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/privacy-report.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/usage.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/ports.png) |

| Shield | Alarm | Alarm event | Guest Wi-Fi |
|---|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/shield.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/alarm.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/alarm-event.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/guest.png) |

| Guest sign-in page | Sign-in page port | Internet health | Smart home |
|---|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/guest-portal.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/guest-port.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/internet.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/iot.png) |

| Home map | Map upstairs | Drawing rooms | Placing routers |
|---|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/map.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/map-upstairs.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/map-rooms.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/map-routers.png) |

| VPNs | Settings | Light mode |
|---|---|---|
| ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/vpns.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/settings.png) | ![](https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/images/cudy-sentinel/overview-light.png) |

*Screens show the built-in demo network.*

## What each part does

### Overview
The home screen. Live download and upload speed, how many devices are online, internet health, guest Wi-Fi status, the alarm, today's usage, and anything that needs your attention. Tap any card to go deeper.

### Devices
Every device that has joined your network, grouped by type (phones, computers, TVs, consoles, smart home, cameras…). Sentinel works out the maker from the device's network address (MAC) and shows its badge. New devices are flagged until you approve them.

Tap a device to:
- see its traffic over the last hour to two years
- set its **priority** for bandwidth
- turn its **internet off** or on a **bedtime schedule**
- block traffic types (gaming, streaming, torrents…)
- choose a **VPN**
- see today's usage and open connections
- open its **privacy report** or **inspect its traffic**

### Traffic inspector (Wireshark-style)
**Traffic → Live** is one list of everything on your network, newest first: every DNS lookup, every new connection, and real packets when you capture them. Colours: orange is tracking or data sharing, red is blocked, yellow is unencrypted, blue is encrypted web, purple is a lookup.

- **Quick filters and device picker:** Flagged, Blocked, Web, Lookups, Unencrypted, Packets.
- **Display filters:** a simplified version of Wireshark's filter language, for example:
  - `device contains "TV" and tls`
  - `ip.dst == 34.120.1.10`
  - `tcp.port == 443 or udp.port == 443`
  - `category == ads || blocked`
  - `domain matches "(acr|telemetry)"`

  Tap **?** for tappable examples and the full list of fields.
- **Packet details:** tap any line to see it layer by layer (Ethernet, IP, TCP/UDP, DNS, TLS server name, HTTP) with the raw bytes. From there:
  - **follow the conversation**
  - open the device's privacy report
  - block that address for that device
- **Capture packets:** record a device's real packets for 15 seconds to 10 minutes, optionally with a capture filter. They stream into the list and are saved as **.pcap** to open in Wireshark on a computer.
- **Analyse:** Wireshark's statistics tools, each with a built-in "what this does / when to use it / how" panel:
  - **Conversations:** device ⇄ server pairs, data each way, duration and ports.
  - **Endpoints:** every server and address, and which devices used it.
  - **Protocol hierarchy:** DNS, TLS, QUIC, HTTP and the rest, how much is encrypted.
  - **I/O graph:** activity over time, with tracking highlighted.
  - **Expert info:** data sharing, unencrypted connections, malware, DNS bypass, unusual ports and new trackers, each explained.
- **Export** the filtered list as CSV.

### Leak finder (privacy reports)
**Traffic → Leaks** ranks every device by how much it shares, with a plain verdict: *Sharing data*, *Some tracking*, *Worth a look*, *Light tracking* or *Looks clean*. A device's **privacy report** shows:

- **Shares what you watch:** smart-TV *automatic content recognition* (ACR) services such as Samsung ACR, LG / Alphonso, Vizio Inscape, Samba TV and Gracenote. ACR fingerprints whatever is on screen, from any input including a laptop on HDMI, and reports it for advertising. The report names the TV settings to switch off.
- **Fetches ads / reports how it's used:** advertising and telemetry services.
- **Sends more than it receives:** servers that got more data from the device than they sent back.
- **Uses unencrypted connections**, **tries to hide its lookups** (DNS bypass), and **uses iCloud Private Relay**. Private Relay is explained as a privacy feature, not a leak.

**Block these for [device]** stops those addresses for that one device; unblock any time.

### Usage tracker
Which apps and sites each device used, for how long and how much data, for today, 7 or 30 days. Tap an app to see who used it and on which days. With connection data, time is measured from real traffic; otherwise it's estimated from lookups.

### Ports & connections
Every remote port devices used (443 secure web, 3074 online gaming, 554 camera streams…), how many devices and how much data, plus each device's live connections. Risky ports (Telnet, remote desktop, torrents, file sharing to the internet) trigger an alert.

### Shield (ad, tracker and threat blocking)
Sentinel is your network's DNS, so it can block ads, trackers, malware and phishing for every device, including TVs and consoles that can't run an ad blocker.

- **Block lists:** well-known lists, updated automatically.
- **Your own lists:** allow and block lists.
- **Hidden-lookup protection:** blocks devices that try to skip it with their own encrypted DNS.
- **Block rules:** stop WhatsApp, Facebook, TikTok, YouTube, Instagram, Netflix, Roblox or your own app groups on chosen devices at chosen times. Build groups from what you see in the live list.
- **Every blocked attempt is recorded**: which device, what it tried to reach, and why it was blocked.

### Alarm & cameras
Arm the house in **Home**, **Night** or **Away** mode and choose which cameras watch in each.

- **Cameras:** from Home Assistant, or straight from Hikvision, Dahua, Reolink, EZVIZ, Tapo, Uniview or any snapshot / RTSP camera.
- **Live view:** a camera grid and full-screen live view.
- **Motion:** from the camera's motion sensor, or Sentinel comparing pictures. It ignores lights switching on and night mode.
- **When the alarm goes off:**
  - a critical iPhone alert with a picture
  - a 30-second clip saved to Home Assistant's media folder
  - optional sirens, lights or scripts
- **Offline or tampered cameras** alert you, critically when the alarm is armed.
- **Existing alarm panels** (via Home Assistant) can be armed, disarmed and kept in sync.

### Guest Wi-Fi
One button. While it's on:
1. New devices get **30 minutes** of internet. You can change the time.
2. Their phone pops up a sign-in page with a countdown.
3. You get a push with each guest's **6-digit code**.
4. A correct code lets them stay for good, for a day, a week or 30 days. No code means they're blocked when the time runs out.

You can approve, extend or block guests from the app, and show a QR code so guests can join your Wi-Fi. The sign-in page's port is adjustable and lists the ports already in use. Only port 80 pops up by itself; on other ports guests open a link or QR code.

### VPNs per device
Add several WireGuard or OpenVPN services (paste or import the config) and choose which device uses which, with a kill switch so nothing leaks if a tunnel drops. Works on an OpenWrt Cudy, through Home Assistant (gateway mode), or with the Cudy's own VPN.

### Internet health & ISP switching
- **Speed and line checks:**
  - scheduled and on-demand speed tests
  - ping and traceroute with history
  - continuous connection monitoring with outage alerts
- **ISP switching:** save several internet logins (PPPoE accounts, other ISPs) and switch with one tap. If the new one doesn't come online within 90 seconds, Sentinel switches back automatically.

### Home map
Draw your home floor by floor with room blocks, or start from an apartment, house or double-storey layout, then place each router and mesh satellite where it stands. Every online device appears live around the router it's actually connected to: dashed lines for Wi-Fi, solid for cable, with band, signal and speed in the list below. Pin wired devices to a room. Each device's page shows where it is, e.g. *Lounge · Ground floor*.

### Smart home watch
Smart plugs, cameras, speakers and sensors are found and grouped automatically. Mark the critical ones (the fish-tank pump, the geyser) and get a **critical alert that rings even on silent** if they drop off the network, plus a "back online" message.

### iPhone app & Face ID
Open Sentinel from the Home Assistant app, or add the direct link (`https://sentinel.home.arpa:8443`) to your home screen. It's protected by a password, and Face ID unlocks it via passkeys. The app has light and dark mode, plus 2 years of searchable history with CSV export.

## What Sentinel can see on your network

| | Stock Cudy firmware | Cudy on OpenWrt (SSH) | Devices routed through Home Assistant |
|---|---|---|---|
| Devices, speeds, new-device alerts | ✅ | ✅ | ✅ |
| Every DNS lookup per device (Shield, Leaks, Usage) | ✅ | ✅ | ✅ |
| Connections, ports, upload vs download | – | ✅ | ✅ |
| Packet capture (.pcap) | Home Assistant's own traffic only | ✅ (`opkg install tcpdump-mini`) | ✅ |
| Firewall, speed limits on the router | Internet on/off | ✅ full | ✅ |

Encrypted content (HTTPS, QUIC, encrypted DNS) can't be read by Sentinel, Wireshark or anyone else. You see **who talked to where, when and how much**, which is what you need to find leaks.

## Install

1. In Home Assistant: **Settings → Add-ons → Add-on Store → ⋮ → Repositories**, and add `https://github.com/JonPallatte/home-cloud-apps`.
   Or copy the `cudy_sentinel` folder into your `/addons` folder and choose **⋮ → Check for updates**.
2. Install **Cudy Sentinel**, start it, and open it from the sidebar.
3. Sign in to your Cudy router in the app (**Settings → Routers**).
4. Point your router's DNS at Home Assistant's address, so Shield, Leaks and Usage see every lookup.
5. On your iPhone, open the direct link, set a password, enable Face ID and **Add to Home Screen**.

The full guide is in [cudy_sentinel/DOCS.md](DOCS.md), and also inside the app under **Settings → User guide**. Changes are listed in the [CHANGELOG](CHANGELOG.md).

**Prefer it ready-made?** Pre-installed boxes are available:
- **Sentinel Lite:** HP t430, 2 GB / 32 GB, R999
- **Sentinel Pro:** HP t530, 16 GB / 128 GB SSD, upgradable to 512 GB, from R2,399

The software on its own is R199 once-off, with all updates included.

## Requirements

- Home Assistant OS or Supervised, on amd64 or aarch64 hardware.
- One or more Cudy routers (stock firmware or OpenWrt).
- For the alarm: cameras in Home Assistant, or cameras with a snapshot or RTSP address.
- For packet capture: an OpenWrt Cudy with tcpdump, or devices routed through Home Assistant.

## Privacy

Everything Sentinel collects stays on your Home Assistant machine: logs, usage, captures and camera clips. Nothing is sent anywhere except the alerts you choose to receive through the Home Assistant app. The usage tracker and inspector show what devices on your network do, so let the people in your home know they're switched on.

## Troubleshooting

| Problem | Fix |
|---|---|
| New features don't show after updating | Fully close and reopen the app. Check **Settings → Version**. Since 0.6.1 the app reloads itself if it's showing old screens. |
| A block rule doesn't stop an app | Check the device page for **Not using Sentinel for lookups**. Keep **Apply straight away** on in the rule. On OpenWrt, server addresses are blocked too. See *Why a block might not work* in the docs. |
| No devices / data | Sign in to the router under **Settings → Routers** and check the password; the add-on log shows connection errors. |
| Shield, Leaks or Usage are empty | Your router must hand out Home Assistant's address as DNS (Cudy app → Network → LAN / DHCP → DNS). |
| Ports, uploads and capture say they need connection data | Use a Cudy on OpenWrt added with SSH (and `opkg install tcpdump-mini` for capture), or route devices through Home Assistant. |
| Guest sign-in page doesn't pop up | It must be on port 80, and DNS must point to Home Assistant. See **Guest Wi-Fi → Sign-in page** for what uses port 80. |
| Face ID option missing | Open the direct link over HTTPS and install the certificate profile from **Settings → Direct link**. |

## Join the development community

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](../CONTRIBUTING.md).

- **Found a bug?** [Open an issue](https://github.com/JonPallatte/home-cloud-apps/issues/new/choose) with your router model and the add-on log.
- **Have an idea?** Open a feature request or start a discussion.
- **Want to code?** Sentinel runs in **demo mode** on any PC, with a simulated network, cameras, guests and a TV that leaks, so no router is needed.

## Licence

GPL-3.0. Bundles the Cudy LuCI client from [usersaynoso/ha-cudy-router](https://github.com/usersaynoso/ha-cudy-router) (GPL-3.0), unmodified, in `cudy_sentinel/app/vendor/cudy_luci`.

Cudy is a trademark of its owner. Cudy Sentinel is independent and not affiliated with or endorsed by Cudy. Wireshark is a trademark of the Wireshark Foundation; Sentinel is not affiliated with it.
