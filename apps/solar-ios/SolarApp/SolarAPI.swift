import Foundation

/// Talks to Solar's own backend directly over the local network (or Tailscale, if that's how
/// it's reached) - the same direct-access port and API key mechanism Solar's own "External app
/// access" settings card already provides. This app never talks to Home Assistant itself;
/// Solar's backend is the only thing it calls, and Solar is the one with the Home Assistant
/// connection and the SUPERVISOR_TOKEN.
final class SolarAPI {
    static let shared = SolarAPI()
    private init() {}

    private var baseURL: URL? {
        guard let host = UserDefaults.standard.string(forKey: "solarHost"), !host.isEmpty else { return nil }
        // Accepts either a bare host ("homeassistant.tailXXXX.ts.net") or a full "host:port" -
        // defaults to the documented direct-access port (8301) if none is given, matching
        // Solar's own config.yaml.
        let trimmed = host.trimmingCharacters(in: .whitespacesAndNewlines)
        let withScheme = trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") ? trimmed : "http://\(trimmed)"
        let withPort = withScheme.contains(":", after: "//") ? withScheme : "\(withScheme):8301"
        return URL(string: withPort)
    }

    private var apiKey: String? {
        UserDefaults.standard.string(forKey: "solarApiKey")
    }

    var isConfigured: Bool {
        baseURL != nil && apiKey != nil && !(apiKey ?? "").isEmpty
    }

    func fetchDashboard() async throws -> DashboardData {
        try await get("api/ios-dashboard", as: DashboardData.self)
    }
    func fetchEventLog() async throws -> [EventLogEntry] {
        try await get("api/event-log", as: [EventLogEntry].self)
    }
    func fetchBatteryPctHistory() async throws -> BatteryPctHistoryResponse {
        try await get("api/battery-pct-history", as: BatteryPctHistoryResponse.self)
    }
    func fetchVoltagePvHistory() async throws -> [PowerSample] {
        try await get("api/voltage-pv-history", as: [PowerSample].self)
    }
    func fetchPowerFlowHistory() async throws -> PowerFlowHistoryResponse {
        try await get("api/power-flow-history", as: PowerFlowHistoryResponse.self)
    }

    /// Shared plumbing behind every endpoint above - same auth header and error handling as
    /// fetchDashboard(), just generic over the response type so each call site above stays a
    /// one-liner rather than repeating the request/response/error dance four more times.
    private func get<T: Decodable>(_ path: String, as type: T.Type) async throws -> T {
        guard let base = baseURL, let key = apiKey, !key.isEmpty else {
            throw SolarAPIError.notConfigured
        }
        let url = base.appendingPathComponent(path)
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue(key, forHTTPHeaderField: "X-API-Key")
        request.timeoutInterval = 10

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw SolarAPIError.network(error)
        }
        guard let http = response as? HTTPURLResponse else {
            throw SolarAPIError.server("No response from Solar.")
        }
        if http.statusCode == 200 {
            do {
                return try JSONDecoder().decode(T.self, from: data)
            } catch {
                throw SolarAPIError.decoding(error)
            }
        }
        if let decoded = try? JSONDecoder().decode(APIErrorResponse.self, from: data) {
            throw SolarAPIError.server(decoded.error)
        }
        throw SolarAPIError.server("Solar returned an error (status \(http.statusCode)).")
    }
}

private extension String {
    /// True if a ":" appears anywhere after the given substring - used here to detect whether
    /// a host string already includes an explicit port after its "//" scheme separator.
    func contains(_ substring: String, after marker: String) -> Bool {
        guard let markerRange = range(of: marker) else { return false }
        return self[markerRange.upperBound...].contains(substring)
    }
}
