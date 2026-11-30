import SwiftUI
import Charts

struct HistoryView: View {
    enum Section: String, CaseIterable, Identifiable {
        case pattern = "24h Pattern"
        case batteryPct = "Battery %"
        case usage = "Daily Usage"
        case peak = "Peak Usage"
        var id: String { rawValue }
    }

    @State private var selected: Section = .pattern
    @State private var errorMessage: String?

    @State private var samples: [PowerSample] = []
    @State private var batteryPct: BatteryPctHistoryResponse?
    @State private var powerFlow: PowerFlowHistoryResponse?
    @State private var monthOffset = 0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Picker("Section", selection: $selected) {
                    ForEach(Section.allCases) { s in Text(s.rawValue).tag(s) }
                }
                .pickerStyle(.segmented)

                if let errorMessage {
                    Text(errorMessage).font(.footnote).foregroundStyle(.orange)
                }

                switch selected {
                case .pattern: patternChart
                case .batteryPct: batteryPctChart
                case .usage: usageCharts
                case .peak: peakChart
                }
            }
            .padding(16)
        }
        .navigationTitle("History")
        .task { await loadAll() }
        .refreshable { await loadAll() }
    }

    private func loadAll() async {
        do {
            async let s = SolarAPI.shared.fetchVoltagePvHistory()
            async let b = SolarAPI.shared.fetchBatteryPctHistory()
            async let p = SolarAPI.shared.fetchPowerFlowHistory()
            (samples, batteryPct, powerFlow) = try await (s, b, p)
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: 24h power pattern - solar, load, and battery flow overlaid, same idea as the web
    // app's own chart: the shape of a day, solar ramping up, covering load, battery picking up
    // overnight, solar resuming the next morning.
    @ViewBuilder
    private var patternChart: some View {
        Text("Solar, load, and battery flow over the last few days. Battery is signed - above zero is discharging, below is charging.")
            .font(.caption).foregroundStyle(.secondary)
        if samples.isEmpty {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        } else {
            Chart {
                ForEach(samples) { s in
                    LineMark(x: .value("Time", s.date), y: .value("Watts", s.pvTotal), series: .value("Series", "Solar"))
                        .foregroundStyle(.orange)
                }
                ForEach(samples) { s in
                    if let load = s.loadPower {
                        LineMark(x: .value("Time", s.date), y: .value("Watts", load), series: .value("Series", "Load"))
                            .foregroundStyle(.red)
                    }
                }
                ForEach(samples) { s in
                    if let battery = s.batteryNetPower {
                        LineMark(x: .value("Time", s.date), y: .value("Watts", battery), series: .value("Series", "Battery"))
                            .foregroundStyle(.teal)
                    }
                }
            }
            .frame(height: 240)
            .chartXAxis { AxisMarks(values: .stride(by: .hour, count: 12)) { AxisValueLabel(format: .dateTime.hour()) } }
            .chartLegend(position: .bottom)
        }
    }

    // MARK: Daily battery % dropped-to / ended-at
    @ViewBuilder
    private var batteryPctChart: some View {
        Text("The lowest state of charge reached each day against what it had recovered to.")
            .font(.caption).foregroundStyle(.secondary)
        if let today = batteryPct?.today {
            HStack(spacing: 20) {
                VStack(alignment: .leading) {
                    Text("Today's low").font(.caption2).foregroundStyle(.secondary)
                    Text("\(Int(today.min))%").font(.title3).bold().foregroundStyle(.red)
                }
                VStack(alignment: .leading) {
                    Text("Most recent").font(.caption2).foregroundStyle(.secondary)
                    Text("\(Int(today.end))%").font(.title3).bold().foregroundStyle(.teal)
                }
            }
        }
        if let history = batteryPct?.history, !history.isEmpty {
            // Flattened into one row per (day, series) pair, each with its own value - this is
            // the standard shape Swift Charts groups automatically via foregroundStyle(by:),
            // simpler and more reliably correct than mixing two differently-styled BarMarks
            // with an explicit position(by:) for the same effect.
            struct BatteryBar: Identifiable {
                let id = UUID()
                let date: String
                let series: String
                let value: Double
            }
            let bars: [BatteryBar] = history.sorted { $0.key < $1.key }.flatMap { date, day in
                [BatteryBar(date: shortDate(date), series: "Dropped to", value: day.min),
                 BatteryBar(date: shortDate(date), series: "Ended at", value: day.end)]
            }
            Chart(bars) { bar in
                BarMark(x: .value("Date", bar.date), y: .value("Percent", bar.value))
                    .foregroundStyle(by: .value("Series", bar.series))
            }
            .chartForegroundStyleScale(["Dropped to": .red, "Ended at": .teal])
            .frame(height: 220)
            .chartLegend(position: .bottom)
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        }
    }

    // MARK: Battery usage per day + solar-covered usage per day
    @ViewBuilder
    private var usageCharts: some View {
        if let today = powerFlow?.today {
            HStack(spacing: 20) {
                VStack(alignment: .leading) {
                    Text("Battery today").font(.caption2).foregroundStyle(.secondary)
                    Text(String(format: "%.1f kWh", today.batteryDischargeKwh)).font(.title3).bold().foregroundStyle(.teal)
                }
                VStack(alignment: .leading) {
                    Text("Solar-covered today").font(.caption2).foregroundStyle(.secondary)
                    Text(String(format: "%.1f kWh", today.solarDirectKwh)).font(.title3).bold().foregroundStyle(.orange)
                }
            }
        }
        if let history = powerFlow?.history, !history.isEmpty {
            let rows = history.sorted { $0.key < $1.key }

            Text("Battery usage per day").font(.subheadline).bold()
            Chart {
                ForEach(rows, id: \.key) { date, day in
                    BarMark(x: .value("Date", shortDate(date)), y: .value("kWh", day.batteryDischargeKwh))
                        .foregroundStyle(.teal)
                }
            }
            .frame(height: 180)

            Text("Solar-covered usage per day (estimate)").font(.subheadline).bold().padding(.top, 8)
            Text("The lower of solar output and load, integrated over the day - a good indicator of the pattern, not an exact meter reading.")
                .font(.caption2).foregroundStyle(.secondary)
            Chart {
                ForEach(rows, id: \.key) { date, day in
                    BarMark(x: .value("Date", shortDate(date)), y: .value("kWh", day.solarDirectKwh))
                        .foregroundStyle(.orange)
                }
            }
            .frame(height: 180)
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        }
    }

    // MARK: Daily peak usage, by month
    @ViewBuilder
    private var peakChart: some View {
        let calendar = Calendar.current
        let targetMonth = calendar.date(byAdding: .month, value: monthOffset, to: Date()) ?? Date()
        let monthPrefix = monthPrefixString(targetMonth)
        let allHistory = powerFlow?.history ?? [:]
        let monthRows = allHistory.filter { $0.key.hasPrefix(monthPrefix) }.sorted { $0.key < $1.key }
        let earliestMonth = allHistory.keys.sorted().first.map { String($0.prefix(7)) }
        let canGoEarlier = earliestMonth == nil || monthPrefix > earliestMonth!

        Text("Highest load wattage reached each day - navigate month by month to compare seasons.")
            .font(.caption).foregroundStyle(.secondary)

        HStack {
            Button { monthOffset -= 1 } label: { Image(systemName: "chevron.left") }
                .disabled(!canGoEarlier)
            Spacer()
            Text(targetMonth.formatted(.dateTime.month(.wide).year())).bold()
            Spacer()
            Button { monthOffset = min(0, monthOffset + 1) } label: { Image(systemName: "chevron.right") }
                .disabled(monthOffset >= 0)
        }

        if monthRows.isEmpty {
            Text("No data for this month yet.").foregroundStyle(.secondary).padding(.top, 20)
        } else {
            Chart {
                ForEach(monthRows, id: \.key) { date, day in
                    BarMark(x: .value("Day", String(date.suffix(2))), y: .value("Watts", day.peakLoadWatts))
                        .foregroundStyle(.red)
                }
            }
            .frame(height: 220)
        }
    }

    private func shortDate(_ iso: String) -> String {
        String(iso.suffix(5)) // "MM-DD" off a "YYYY-MM-DD" key
    }
    private func monthPrefixString(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM"
        return f.string(from: date)
    }
}

#Preview {
    NavigationStack { HistoryView() }
}
