# VoIP Phone (iPhone SIP client)

**Version 1.0.0 (build 1)**

![VoIP Phone screens](../../images/voip-phone.png)

*UI preview with demo data. These screens are drawn from the app's layout, not captured on a device.*

A SwiftUI SIP softphone for iPhone built on the Linphone SDK, with CallKit
(native iOS call screen, lock-screen answering, Recents) and automatic codec
switching between Wi-Fi and mobile data.

## Build it (on a Mac)

1. Install Xcode 15+ and XcodeGen: `brew install xcodegen`
2. In this folder (`apps/voip-phone-ios`) run: `xcodegen generate`
3. Open `VoIPPhone.xcodeproj`. Xcode downloads the Linphone package on first open
   (a few hundred MB).
4. In **Signing & Capabilities** pick your Apple ID team. Change the bundle ID if
   needed.
5. Plug in your iPhone, select it and press **Run**. CallKit and the mic don't work
   properly in the Simulator, so use a real device.

A free Apple ID works, but the app expires after 7 days. A paid developer account
($99/yr) keeps it running for a year and lets you use TestFlight.

## Set up your account

Go to **Account**, enter your username/extension, password and SIP domain, then tap
**Save & register**. Credentials go into the iOS Keychain.

- **Transport:** UDP works for most providers. Use TLS (usually port 5061) if your
  provider supports it, because mobile networks often break UDP SIP.
- **Outbound proxy / Auth ID:** only fill these in if your provider gives you them.
- **SRTP:** turn it on only if your provider supports encrypted media.

## Codec strategy

| Network | Priority order | Why |
|---|---|---|
| **Wi-Fi** | Opus 40 kbps → G.722 → G.711a → G.711µ → G.729 | Best HD audio when there's plenty of bandwidth |
| **Mobile data** | Opus 20 kbps (FEC + DTX) → G.729 → G.722 → G.711 | Survives packet loss and jitter, uses little data |
| **Low Data Mode / hotspot** | Opus 12 kbps → G.729 → G.711 | Uses as little data as possible |

On every network the app also turns on adaptive bitrate control and an adaptive
jitter buffer. When you move from Wi-Fi to 4G during a call, the app re-sends its
codec list. Your provider uses the first codec in the list that it also supports,
so if Opus calls fail, check which codecs your provider allows.

Data use per hour: Opus 20 kbps ≈ 15–20 MB, G.729 ≈ 12 MB, G.711 ≈ 40 MB.

The codec lists are in `VoIPPhone/Core/CodecPolicy.swift`.

## Limitation: incoming calls when the app is closed

iOS stops apps from keeping a SIP connection open in the background. You get incoming
calls while the app is open or was used recently. To ring reliably when the app is
closed, you need **PushKit VoIP push notifications**. That needs either:
- a SIP provider that supports push, or
- a push proxy such as Linphone's Flexisip in front of your provider.

The CallKit parts are already in place, so push can be added later.

## Licence note

The Linphone SDK is GPLv3. That's fine for personal use. If you publish the app
closed-source on the App Store, you need a commercial licence from Belledonne
Communications.

## Files

- `Core/SIPManager.swift`: Linphone core, registration, calls, CallKit
- `Core/CodecPolicy.swift`: codec profiles for each network type
- `Core/NetworkMonitor.swift`: detects Wi-Fi, mobile data and Low Data Mode
- `Core/SIPCredentials.swift`: credential model and Keychain storage
- `Views/`: keypad, account settings, in-call screen
