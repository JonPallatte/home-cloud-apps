import SwiftUI

struct DashboardView: View {
    @State private var data: DashboardData?
    @State private var errorMessage: String?
    @State private var isLoading = false
    @State private var showSettings = false
    @State private var autoRefreshTask: Task<Void, Never>?

    private let gridColumns = [GridItem(.flexible()), GridItem(.flexible())]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    if let message = errorMessage {
                        errorBanner(message)
                    }

                    if let data {
                        if let fault = data.activeFault {
                            codeBanner(fault, tint: .red, label: "Active fault")
                        }
                        if let warning = data.activeWarning {
                            codeBanner(warning, tint: .orange, label: "Active warning")
                        }
                        LazyVGrid(columns: gridColumns, spacing: 12) {
                            tile(icon: "sun.max.fill", tint: .orange,
                                 value: data.pvTodayTotal.map { String(format: "%.1f", $0) } ?? "-",
                                 label: "kWh today")
                            tile(icon: "calendar", tint: .secondary,
                                 value: data.daysBuffer.map { String(format: "%.1f", $0) } ?? "-",
                                 label: "days buffer")
                        }

                        excessBanner(data)

                        LazyVGrid(columns: gridColumns, spacing: 12) {
                            liveTile(title: "Solar (live)", value: data.pvTotalPower, unit: "W", tint: .orange)
                            batteryTile(data)
                            liveTile(title: "Grid (live)",
                                      value: (data.gridImportPower ?? 0) > 0 ? data.gridImportPower : data.gridExportPower,
                                      unit: "W", tint: .primary,
                                      subtitle: data.gridConnected == true ? "Connected" : "No grid feed",
                                      subtitleTint: data.gridConnected == true ? .teal : .red)
                            tile(icon: "bolt.horizontal", tint: .secondary,
                                 value: data.last30DaysGridImportKwh.map { String(format: "%.0f", $0) } ?? "-",
                                 label: "Grid import (30d)")
                        }
                    } else if isLoading {
                        ProgressView("Loading...")
                            .padding(.top, 60)
                    }
                }
                .padding(16)
            }
            .refreshable { await load() }
            .navigationTitle("Solar")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                    }
                }
            }
            .sheet(isPresented: $showSettings) {
                SettingsView()
            }
            .task {
                await load()
                startAutoRefresh()
            }
            .onDisappear {
                autoRefreshTask?.cancel()
            }
        }
    }

    private func load() async {
        guard SolarAPI.shared.isConfigured else {
            errorMessage = SolarAPIError.notConfigured.localizedDescription
            showSettings = true
            return
        }
        isLoading = true
        do {
            data = try await SolarAPI.shared.fetchDashboard()
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func startAutoRefresh() {
        autoRefreshTask?.cancel()
        autoRefreshTask = Task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 30_000_000_000) // 30s - a live dashboard, not a historical chart
                if Task.isCancelled { break }
                await load()
            }
        }
    }

    @ViewBuilder
    private func codeBanner(_ active: ActiveCode, tint: Color, label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption2).foregroundStyle(tint)
            Text("\(active.code): \(active.description)").font(.footnote).bold()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(tint.opacity(0.12))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private func errorBanner(_ message: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
            Text(message).font(.footnote)
            Spacer()
        }
        .padding(12)
        .background(Color.orange.opacity(0.12))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private func excessBanner(_ data: DashboardData) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Live excess power right now").font(.footnote).foregroundStyle(.secondary)
            if let excess = data.excessWatts {
                Text(String(format: "%+.0f W", excess))
                    .font(.system(size: 34, weight: .bold, design: .monospaced))
                    .foregroundStyle(excess >= 0 ? .teal : .primary)
                HStack(spacing: 4) {
                    Text(data.pvTotalPower.map { String(format: "%.0fW generating", $0) } ?? "")
                    Text("-")
                    Text(data.loadPower.map { String(format: "%.0fW load", $0) } ?? "")
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            } else {
                Text("-").font(.system(size: 34, weight: .bold, design: .monospaced))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder
    private func tile(icon: String, tint: Color, value: String, label: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: icon).foregroundStyle(tint)
            Text(value).font(.system(size: 26, weight: .heavy, design: .monospaced))
            Text(label).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder
    private func liveTile(title: String, value: Double?, unit: String, tint: Color, subtitle: String? = nil, subtitleTint: Color = .secondary) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(value.map { String(format: "%.0f %@", $0, unit) } ?? "-")
                .font(.system(size: 20, weight: .heavy, design: .monospaced))
                .foregroundStyle(tint)
            if let subtitle {
                Text(subtitle).font(.caption2).foregroundStyle(subtitleTint)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder
    private func batteryTile(_ data: DashboardData) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Battery (live)").font(.caption).foregroundStyle(.secondary)
            Text(data.batteryDisplayWatts.map { String(format: "%@%.0f W", data.batteryIsDischarging ? "-" : "+", $0) } ?? "-")
                .font(.system(size: 20, weight: .heavy, design: .monospaced))
                .foregroundStyle(data.batteryIsDischarging ? .red : .teal)
            if let temp = data.batteryTemperature {
                Text(String(format: "%.0f°C", temp)).font(.caption2).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }
}

#Preview {
    DashboardView()
}
