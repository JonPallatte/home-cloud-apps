import SwiftUI

struct AccountView: View {
    @EnvironmentObject var sip: SIPManager
    @State private var creds = KeychainStore.load() ?? SIPCredentials()
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        Circle().fill(statusColor).frame(width: 10, height: 10)
                        Text(sip.registration.label)
                    }
                }

                Section("SIP credentials") {
                    TextField("Username / extension", text: $creds.username)
                        .textContentType(.username)
                    SecureField("Password", text: $creds.password)
                        .textContentType(.password)
                    TextField("SIP domain (e.g. sip.provider.com)", text: $creds.domain)
                        .keyboardType(.URL)
                    TextField("Display name (optional)", text: $creds.displayName)
                }
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()

                Section("Advanced") {
                    TextField("Auth ID (if different)", text: $creds.authUsername)
                    TextField("Outbound proxy (optional, host:port)", text: $creds.proxy)
                        .keyboardType(.URL)
                    Picker("Transport", selection: $creds.transport) {
                        ForEach(SIPTransport.allCases) { Text($0.rawValue).tag($0) }
                    }
                    Toggle("Encrypt audio (SRTP)", isOn: $creds.useSRTP)
                }
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()

                Section {
                    Button("Save & register") {
                        do { try sip.register(creds); error = nil }
                        catch { self.error = error.localizedDescription }
                    }
                    .disabled(!creds.isComplete)
                    if sip.registration != .notConfigured {
                        Button("Sign out", role: .destructive) {
                            sip.signOut(); creds = SIPCredentials()
                        }
                    }
                }
                if let error { Text(error).foregroundStyle(.red).font(.footnote) }

                Section {
                    LabeledContent("Network", value: sip.network.rawValue)
                    LabeledContent("Codec profile", value: sip.codecProfileName)
                    ForEach(Array(sip.offeredCodecs.enumerated()), id: \.offset) { i, c in
                        Text("\(i + 1). \(c)").font(.callout.monospaced())
                    }
                } header: {
                    Text("Audio codecs")
                } footer: {
                    Text("Codecs switch automatically: HD Opus/G.722 on Wi-Fi, lower-bitrate Opus with packet-loss protection and G.729 on mobile data. Your provider picks the first one it supports.")
                }
            }
            .navigationTitle("Account")
        }
    }

    private var statusColor: Color {
        switch sip.registration {
        case .registered: return .green
        case .registering: return .orange
        case .failed: return .red
        default: return .gray
        }
    }
}
