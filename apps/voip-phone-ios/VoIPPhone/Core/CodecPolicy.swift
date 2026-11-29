import Foundation
import linphonesw

/// Codec priorities per network.
///
/// Wi-Fi  -> quality first: Opus wideband/fullband (~40 kbps), then G.722 (HD voice,
///           64 kbps, widely supported by SA/UK providers), then G.711 as a safe fallback.
/// Mobile -> resilience first: Opus at a lower bitrate (~20 kbps) with in-band FEC and
///           adaptive rate control, then G.729 (8 kbps, narrowband but very light),
///           then G.722 and G.711 only if the provider offers nothing else.
///
/// Opus wins on both because it adapts bitrate on the fly and handles packet loss far
/// better than the older codecs. If your provider does not support Opus, the next
/// entry in the list is negotiated automatically.
struct CodecProfile {
    let name: String
    let order: [(mime: String, rate: Int?)]   // nil rate = any clock rate
    let opusBitrateKbps: Int
    let jitterBufferMs: Int

    static let wifi = CodecProfile(
        name: "Wi-Fi (HD)",
        order: [("opus", 48000), ("G722", 8000), ("PCMA", 8000), ("PCMU", 8000), ("G729", 8000)],
        opusBitrateKbps: 40,
        jitterBufferMs: 60)

    static let cellular = CodecProfile(
        name: "Mobile data (resilient)",
        order: [("opus", 48000), ("G729", 8000), ("G722", 8000), ("PCMA", 8000), ("PCMU", 8000)],
        opusBitrateKbps: 20,
        jitterBufferMs: 100)

    /// Low Data Mode / hotspot: squeeze bandwidth as far as possible.
    static let constrained = CodecProfile(
        name: "Low data",
        order: [("opus", 48000), ("G729", 8000), ("PCMA", 8000), ("PCMU", 8000)],
        opusBitrateKbps: 12,
        jitterBufferMs: 120)

    static func forNetwork(_ kind: NetworkKind, expensive: Bool) -> CodecProfile {
        switch kind {
        case .wifi, .wired: return expensive ? .constrained : .wifi
        case .cellular:     return expensive ? .constrained : .cellular
        case .none:         return .cellular
        }
    }
}

enum CodecPolicy {
    /// Applies a profile to the Linphone core: enables + orders codecs, disables the rest.
    static func apply(_ profile: CodecProfile, to core: Core) {
        let available = core.audioPayloadTypes
        var ordered: [PayloadType] = []

        for wanted in profile.order {
            if let pt = available.first(where: { candidate in
                candidate.mimeType.caseInsensitiveCompare(wanted.mime) == .orderedSame &&
                (wanted.rate == nil || candidate.clockRate == wanted.rate!) &&
                !ordered.contains(where: { $0 === candidate })
            }) {
                ordered.append(pt)
            }
        }

        for pt in available {
            let keep = ordered.contains(where: { $0 === pt })
            _ = try? pt.enable(enabled: keep)
            if keep, pt.mimeType.lowercased() == "opus" {
                pt.normalBitrate = profile.opusBitrateKbps
                // useinbandfec=1 lets Opus recover lost packets on bad mobile links;
                // usedtx=1 saves data during silence.
                pt.recvFmtp = "useinbandfec=1; usedtx=1"
                pt.sendFmtp = "useinbandfec=1; usedtx=1"
            }
        }

        // Put preferred codecs first, keep the (disabled) rest after.
        core.audioPayloadTypes = ordered + available.filter { pt in !ordered.contains(where: { $0 === pt }) }

        core.adaptiveRateControlEnabled = true
        core.audioAdaptiveJittcompEnabled = true
        core.audioJittcomp = profile.jitterBufferMs
    }

    /// Human-readable list of what will be offered, for the settings screen.
    static func summary(for core: Core) -> [String] {
        core.audioPayloadTypes.filter { $0.enabled() }.map {
            $0.mimeType.lowercased() == "opus"
                ? "Opus \($0.normalBitrate) kbps"
                : "\($0.mimeType) \($0.clockRate / 1000) kHz"
        }
    }
}
