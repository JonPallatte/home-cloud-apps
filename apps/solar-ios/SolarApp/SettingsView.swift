import SwiftUI

struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @AppStorage("solarHost") private var host: String = ""
    @AppStorage("solarApiKey") private var apiKey: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("e.g. homeassistant.tailXXXX.ts.net", text: $host)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("Solar address")
                } footer: {
                    Text("The same address you use for Home Assistant, without a port - this app adds :8301 automatically to reach Solar's direct-access port. If Solar is configured on a different port, include it explicitly (host:port).")
                }

                Section {
                    SecureField("API key", text: $apiKey)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("API key")
                } footer: {
                    Text("Copy this from Solar's own web app: System tab -> External app access.")
                }
            }
            .navigationTitle("Settings")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}

#Preview {
    SettingsView()
}
