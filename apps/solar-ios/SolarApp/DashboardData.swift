import Foundation

/// Mirrors the JSON shape returned by Solar's `/api/ios-dashboard` endpoint exactly.
/// Every field is Optional because the backend itself returns `null` for anything it
/// couldn't read from Home Assistant at that moment (an unconfigured entity, a brief
/// unavailability) - matching that honestly here means the UI has to handle "no value yet"
/// rather than silently coercing a missing reading into a misleading zero.
struct DashboardData: Codable {
    let pv1Power: Double?
    let pv2Power: Double?
    let pvTotalPower: Double?
    let pvTodayTotal: Double?

    let batterySoc: Double?
    let batteryDischargePower: Double?
    let batteryChargePower: Double?
    let batteryTemperature: Double?

    let loadPower: Double?
    let gridImportPower: Double?
    let gridExportPower: Double?
    let gridConnected: Bool?

    let excessWatts: Double?
    let daysBuffer: Double?
    let last30DaysGridImportKwh: Double?

    let activeFault: ActiveCode?
    let activeWarning: ActiveCode?

    let updatedAt: String?

    /// Whichever direction the battery is actually flowing right now, for display purposes -
    /// mirrors the same precedence the web dashboard itself uses (discharging shown first).
    var batteryIsDischarging: Bool {
        (batteryDischargePower ?? 0) > 0
    }
    var batteryDisplayWatts: Double? {
        if batteryIsDischarging { return batteryDischargePower }
        if (batteryChargePower ?? 0) > 0 { return batteryChargePower }
        return 0
    }
}

/// Solar's verified SNA3000-6000 WPV fault/warning code tables, decoded server-side (so this
/// app never holds its own copy of that table to drift out of sync) and sent as code + plain
/// description - nil when nothing is currently active.
struct ActiveCode: Codable {
    let code: String
    let description: String
}

/// The error shape Solar's backend returns on a 4xx/5xx - `{ "error": "..." }` - so a real,
/// readable message can reach the person instead of a generic "request failed".
struct APIErrorResponse: Codable {
    let error: String
}

// MARK: - Event log

/// Mirrors /api/event-log - one shared log of fault/warning transitions, notifications sent,
/// and detected wattage/voltage spikes. Fields are optional and vary by `type`, matching exactly
/// how the web app's own JS handles this same polymorphic shape rather than a Swift enum, which
/// would need to track the backend's exact variants and could silently drop a case that's added
/// there later without this file being updated to match.
struct EventLogEntry: Codable, Identifiable {
    let time: String
    let type: String // "fault" | "warning" | "notification" | "spike"
    let code: String?
    let description: String?
    let state: String? // "active" | "cleared", for fault/warning
    let message: String? // for notification
    let string: String? // for spike: "PV1" / "PV2" / an appliance label
    let from: Double?
    let to: Double?
    let direction: String? // "up" | "down", for spike

    var id: String { time + type + (code ?? "") + (message ?? "") }

    var displayText: String {
        switch type {
        case "fault", "warning":
            let verb = state == "active" ? "became active" : "cleared"
            return "\(code ?? "") \(verb): \(description ?? "")"
        case "spike":
            let dir = direction == "up" ? "up" : "down"
            let fromW = from.map { Int($0) } ?? 0
            let toW = to.map { Int($0) } ?? 0
            return "\(string ?? "Reading") jumped \(dir) from \(fromW)W to \(toW)W"
        default:
            return message ?? ""
        }
    }
}

// MARK: - Daily battery % (dropped-to / ended-at)

struct BatteryPctDay: Codable {
    let min: Double
    let end: Double
}
struct BatteryPctToday: Codable {
    let date: String
    let min: Double
    let end: Double
}
struct BatteryPctHistoryResponse: Codable {
    let today: BatteryPctToday?
    let history: [String: BatteryPctDay]
}

// MARK: - 24h power pattern (voltage/PV history, extended with load + battery)

struct PowerSample: Codable, Identifiable {
    let time: String
    let pv1Power: Double?
    let pv2Power: Double?
    let pv1Voltage: Double?
    let pv2Voltage: Double?
    let loadPower: Double?
    let batteryNetPower: Double?

    var id: String { time }
    var pvTotal: Double { (pv1Power ?? 0) + (pv2Power ?? 0) }

    /// Parses the backend's ISO8601 timestamp for charting on a real time axis rather than a
    /// plain string axis - matches the format Date() itself produces server-side.
    var date: Date {
        ISO8601DateFormatter().date(from: time) ?? Date()
    }
}

// MARK: - Daily power flow (battery usage, solar-covered usage, peak load)

struct PowerFlowDay: Codable {
    let batteryDischargeKwh: Double
    let batteryChargeKwh: Double
    let solarDirectKwh: Double
    let peakLoadWatts: Double
    let peakLoadTime: String?
}
struct PowerFlowToday: Codable {
    let date: String
    let batteryDischargeKwh: Double
    let batteryChargeKwh: Double
    let solarDirectKwh: Double
    let peakLoadWatts: Double
}
struct PowerFlowHistoryResponse: Codable {
    let today: PowerFlowToday?
    let history: [String: PowerFlowDay]
}

enum SolarAPIError: LocalizedError {
    case notConfigured
    case server(String)
    case network(Error)
    case decoding(Error)

    var errorDescription: String? {
        switch self {
        case .notConfigured:
            return "Set your Solar add-on's address and API key in Settings first."
        case .server(let message):
            return message
        case .network(let underlying):
            return "Couldn't reach Solar: \(underlying.localizedDescription)"
        case .decoding:
            return "Solar returned something this app didn't expect - it may need updating."
        }
    }
}
