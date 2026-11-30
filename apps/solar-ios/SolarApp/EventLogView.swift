import SwiftUI

struct EventLogView: View {
    @State private var events: [EventLogEntry] = []
    @State private var errorMessage: String?
    @State private var isLoading = false

    private let isoFormatter = ISO8601DateFormatter()

    var body: some View {
        List {
            if let errorMessage {
                Text(errorMessage).font(.footnote).foregroundStyle(.orange)
            }
            ForEach(events.reversed()) { event in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(event.type.uppercased())
                            .font(.caption2).bold()
                            .foregroundStyle(color(for: event.type))
                        Spacer()
                        Text(displayTime(event.time))
                            .font(.caption2).monospaced().foregroundStyle(.secondary)
                    }
                    Text(event.displayText).font(.subheadline)
                }
                .padding(.vertical, 2)
            }
            if events.isEmpty && !isLoading && errorMessage == nil {
                Text("No events recorded yet.").foregroundStyle(.secondary)
            }
        }
        .navigationTitle("Event Log")
        .refreshable { await load() }
        .task { await load() }
    }

    private func load() async {
        isLoading = true
        do {
            events = try await SolarAPI.shared.fetchEventLog()
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func color(for type: String) -> Color {
        switch type {
        case "fault": return .red
        case "warning": return .orange
        case "spike": return .teal
        default: return .secondary
        }
    }

    private func displayTime(_ iso: String) -> String {
        guard let date = isoFormatter.date(from: iso) else { return iso }
        return date.formatted(date: .abbreviated, time: .shortened)
    }
}

#Preview {
    NavigationStack { EventLogView() }
}
