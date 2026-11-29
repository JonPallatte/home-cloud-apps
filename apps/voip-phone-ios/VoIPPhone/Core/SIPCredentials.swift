import Foundation
import Security

enum SIPTransport: String, Codable, CaseIterable, Identifiable {
    case udp = "UDP", tcp = "TCP", tls = "TLS"
    var id: String { rawValue }
}

struct SIPCredentials: Codable, Equatable {
    var username: String = ""
    var authUsername: String = ""   // optional; some providers use a separate auth ID
    var password: String = ""
    var domain: String = ""         // e.g. sip.provider.co.za
    var proxy: String = ""          // optional outbound proxy, e.g. proxy.provider.co.za:5060
    var displayName: String = ""
    var transport: SIPTransport = .udp
    var useSRTP: Bool = false       // encrypt audio (provider must support SDES-SRTP)

    var isComplete: Bool { !username.isEmpty && !password.isEmpty && !domain.isEmpty }
}

/// Stores credentials in the iOS Keychain (never in UserDefaults).
enum KeychainStore {
    private static let service = "com.jonpallatte.voipphone.sip"
    private static let account = "primary"

    static func save(_ creds: SIPCredentials) {
        guard let data = try? JSONEncoder().encode(creds) else { return }
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account]
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    static func load() -> SIPCredentials? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account,
                                    kSecReturnData as String: true,
                                    kSecMatchLimit as String: kSecMatchLimitOne]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(SIPCredentials.self, from: data)
    }

    static func delete() {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account]
        SecItemDelete(query as CFDictionary)
    }
}
